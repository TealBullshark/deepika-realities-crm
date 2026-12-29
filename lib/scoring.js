'use strict';

function clamp(num, min, max) {
  return Math.max(min, Math.min(max, num));
}

function normalizeStr(val) {
  return String(val || '').trim().toLowerCase();
}

/**
 * Evaluates a lead's questionnaire answers against the configured scoring rules.
 * Accepts answers as either:
 *   - { [questionId]: optionIdOrLabel }
 *   - [{ questionId, value, label }]
 */
function evaluateQuestionnaire(rawAnswers, questionnaire) {
  const answersMap = {};
  if (Array.isArray(rawAnswers)) {
    for (const item of rawAnswers) {
      if (item && item.questionId) {
        answersMap[item.questionId] = item.value || item.label || '';
      }
    }
  } else if (rawAnswers && typeof rawAnswers === 'object') {
    Object.assign(answersMap, rawAnswers);
  }

  let score = 0;
  let disqualified = false;
  let disqualifyReason = '';
  const tags = new Set();
  const detailedAnswers = [];
  const extracted = {};

  for (const q of questionnaire.questions || []) {
    const rawVal = answersMap[q.id];
    if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') continue;

    const valNorm = normalizeStr(rawVal);
    const matchedOpt = (q.options || []).find(
      (opt) =>
        normalizeStr(opt.id) === valNorm ||
        normalizeStr(opt.label) === valNorm ||
        normalizeStr(opt.waTitle) === valNorm
    );

    if (matchedOpt) {
      score += Number(matchedOpt.score || 0);
      if (matchedOpt.tag) tags.add(matchedOpt.tag);
      if (matchedOpt.disqualify) {
        disqualified = true;
        disqualifyReason = matchedOpt.label;
      }
      detailedAnswers.push({
        questionId: q.id,
        questionKey: q.key || q.id,
        prompt: q.shortLabel || q.text,
        optionId: matchedOpt.id,
        value: matchedOpt.label,
        score: Number(matchedOpt.score || 0),
        disqualify: Boolean(matchedOpt.disqualify),
      });

      if (q.key === 'budget') {
        extracted.budgetLabel = matchedOpt.label;
        if (matchedOpt.meta && matchedOpt.meta.maxLakhs) {
          extracted.budgetMaxLakhs = matchedOpt.meta.maxLakhs;
        }
        if (matchedOpt.meta && matchedOpt.meta.minLakhs) {
          extracted.budgetMinLakhs = matchedOpt.meta.minLakhs;
        }
      } else if (q.key === 'location') {
        extracted.location = matchedOpt.label;
      } else if (q.key === 'property_type') {
        extracted.propertyType = matchedOpt.label;
      } else if (q.key === 'timeline') {
        extracted.timeline = matchedOpt.label;
      } else if (q.key === 'interest') {
        extracted.interest = matchedOpt.label;
      } else if (q.key === 'financing') {
        extracted.financing = matchedOpt.label;
      }
    } else {
      // Free-text fallback answer
      detailedAnswers.push({
        questionId: q.id,
        questionKey: q.key || q.id,
        prompt: q.shortLabel || q.text,
        optionId: null,
        value: String(rawVal).trim(),
        score: 5,
        disqualify: false,
      });
      score += 5;
      if (q.key === 'location') extracted.location = String(rawVal).trim();
    }
  }

  const hotThreshold = Number(questionnaire.thresholds?.hot ?? 70);
  const warmThreshold = Number(questionnaire.thresholds?.warm ?? 40);

  let finalScore = clamp(score, 0, 100);
  let tier = 'unqualified';
  let suggestedStage = 'questionnaire_sent';
  let autoReminderMinutes = 24 * 60; // default 24h nudge

  if (detailedAnswers.length === 0) {
    tier = 'pending';
    suggestedStage = 'new';
  } else if (disqualified) {
    finalScore = Math.min(finalScore, 15);
    tier = 'not_interested';
    suggestedStage = 'not_interested';
    tags.add('Opted Out');
    autoReminderMinutes = null;
  } else if (finalScore >= hotThreshold) {
    tier = 'hot';
    suggestedStage = 'hot';
    tags.add('Hot Lead');
    autoReminderMinutes = 30; // call within 30 mins
  } else if (finalScore >= warmThreshold) {
    tier = 'warm';
    suggestedStage = 'warm';
    tags.add('Warm Nurture');
    autoReminderMinutes = 24 * 60; // follow up next day
  } else {
    tier = 'not_interested';
    suggestedStage = 'not_interested';
    tags.add('Low Intent');
    autoReminderMinutes = null;
  }

  const summary = disqualified
    ? `Marked Not Interested (${disqualifyReason}).`
    : detailedAnswers.length === 0
      ? 'Awaiting questionnaire response.'
      : `Scored ${finalScore}/100 (${tier.toUpperCase()}) from ${detailedAnswers.length} answers.`;

  return {
    score: finalScore,
    tier,
    suggestedStage,
    disqualified,
    disqualifyReason,
    tags: Array.from(tags),
    extracted,
    detailedAnswers,
    summary,
    autoReminderMinutes,
  };
}

/**
 * Generates a WhatsApp-ready questionnaire message for wa.me deep link or Cloud API.
 */
function buildWhatsAppQuestionnaireText(lead, questionnaire) {
  const firstName = String(lead.name || 'there').trim().split(/\s+/)[0];
  const greeting = (questionnaire.introMessage || 'Hi {{name}}, thank you for your inquiry!')
    .replace(/\{\{name\}\}/g, firstName)
    .replace(/\{\{property\}\}/g, lead.campaign || 'our featured properties');

  const lines = [greeting, ''];
  (questionnaire.questions || []).slice(0, 5).forEach((q, idx) => {
    const opts = (q.options || []).map((o) => o.waTitle || o.label).join(' / ');
    lines.push(`${idx + 1}. ${q.text}`);
    if (opts) lines.push(`   Reply: ${opts}`);
    lines.push('');
  });
  lines.push('Just reply with your preferences and I will share the best matching floor plans & pricing!');
  return lines.join('\n').trim();
}

/**
 * Scores and ranks properties that match a lead's stated preferences.
 */
function matchPropertiesForLead(lead, properties) {
  if (!lead || !Array.isArray(properties)) return [];

  const leadBudget = Number(lead.budgetMaxLakhs || 0);
  const leadLoc = normalizeStr(lead.preferredLocation);
  const leadType = normalizeStr(lead.propertyType);

  return properties
    .map((prop) => {
      let matchScore = 0;
      const reasons = [];

      if (leadBudget > 0 && prop.priceLakhs) {
        const ratio = prop.priceLakhs / leadBudget;
        if (ratio <= 1.05 && ratio >= 0.65) {
          matchScore += 45;
          reasons.push('Within budget');
        } else if (ratio <= 1.2) {
          matchScore += 25;
          reasons.push('Slightly above budget');
        }
      }

      if (leadLoc && leadLoc !== 'open to suggestions') {
        const propLoc = normalizeStr(prop.location);
        if (propLoc.includes(leadLoc) || leadLoc.includes(propLoc)) {
          matchScore += 35;
          reasons.push(`Matches ${prop.location}`);
        } else if (prop.zone && normalizeStr(prop.zone) === normalizeStr(lead.zone)) {
          matchScore += 18;
          reasons.push('Nearby zone');
        }
      }

      if (leadType) {
        const pType = normalizeStr(prop.type + ' ' + prop.config);
        const typeTokens = leadType.split(/[\s/,]+/).filter((t) => t.length >= 3);
        const hit = typeTokens.some((tok) => pType.includes(tok));
        if (hit) {
          matchScore += 20;
          reasons.push(`Matches ${prop.type}`);
        }
      }

      if (prop.status === 'Available') {
        matchScore += 5;
      }

      return {
        ...prop,
        matchScore: clamp(matchScore, 0, 100),
        matchReasons: reasons,
      };
    })
    .filter((p) => p.matchScore >= 20 || (leadBudget === 0 && !leadLoc))
    .sort((a, b) => b.matchScore - a.matchScore);
}

module.exports = {
  evaluateQuestionnaire,
  buildWhatsAppQuestionnaireText,
  matchPropertiesForLead,
};
