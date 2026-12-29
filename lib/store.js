'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function hoursFromNow(h) {
  return new Date(Date.now() + h * 3600 * 1000).toISOString();
}

function daysAgo(d, extraHours = 0) {
  return new Date(Date.now() - (d * 24 + extraHours) * 3600 * 1000).toISOString();
}

function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function createSeedData() {
  const questionnaire = {
    id: 'default_buyer_flow',
    name: 'Meta Ad → WhatsApp Buyer Qualification',
    introMessage:
      'Hi {{name}}! Thanks for checking out {{property}}. To send you the exact floor plans & pricing, could you quickly answer 5 questions?',
    autoSendOnMetaLead: true,
    autoCreateReminder: true,
    thresholds: {
      hot: 70,
      warm: 40,
    },
    questions: [
      {
        id: 'q_interest',
        key: 'interest',
        shortLabel: 'Interest',
        text: 'Are you actively looking to buy a property?',
        options: [
          { id: 'opt_int_yes', label: 'Yes, actively looking', waTitle: 'Yes, actively', score: 25, tag: 'Active Buyer', disqualify: false },
          { id: 'opt_int_explore', label: 'Just exploring options', waTitle: 'Just exploring', score: 10, tag: 'Explorer', disqualify: false },
          { id: 'opt_int_no', label: 'No, not interested right now', waTitle: 'Not interested', score: 0, tag: 'Not Interested', disqualify: true },
        ],
      },
      {
        id: 'q_budget',
        key: 'budget',
        shortLabel: 'Budget',
        text: 'What is your comfortable budget range?',
        options: [
          { id: 'opt_bud_80l', label: '₹60L – ₹90L', waTitle: '₹60L–₹90L', score: 15, tag: 'Mid Segment', meta: { minLakhs: 60, maxLakhs: 90 } },
          { id: 'opt_bud_150l', label: '₹90L – ₹1.8 Cr', waTitle: '₹90L–₹1.8 Cr', score: 20, tag: 'Premium', meta: { minLakhs: 90, maxLakhs: 180 } },
          { id: 'opt_bud_350l', label: '₹1.8 Cr – ₹3.5 Cr', waTitle: '₹1.8–₹3.5 Cr', score: 25, tag: 'Luxury', meta: { minLakhs: 180, maxLakhs: 350 } },
          { id: 'opt_bud_500l', label: '₹3.5 Cr+', waTitle: '₹3.5 Cr+', score: 25, tag: 'Ultra-Luxury', meta: { minLakhs: 350, maxLakhs: 900 } },
        ],
      },
      {
        id: 'q_type',
        key: 'property_type',
        shortLabel: 'Property Type',
        text: 'Which type of property suits you best?',
        options: [
          { id: 'opt_type_3bhk', label: '3 BHK Apartment', waTitle: '3 BHK Flat', score: 10 },
          { id: 'opt_type_villa', label: 'Luxury Villa', waTitle: 'Luxury Villa', score: 12 },
          { id: 'opt_type_penthouse', label: 'Penthouse / Duplex', waTitle: 'Penthouse', score: 12 },
          { id: 'opt_type_plot', label: 'Gated Villa Plot', waTitle: 'Villa Plot', score: 10 },
        ],
      },
      {
        id: 'q_location',
        key: 'location',
        shortLabel: 'Location',
        text: 'Which locality do you prefer?',
        options: [
          { id: 'opt_loc_whitefield', label: 'Whitefield', waTitle: 'Whitefield', score: 10 },
          { id: 'opt_loc_sarjapur', label: 'Sarjapur Road', waTitle: 'Sarjapur Road', score: 10 },
          { id: 'opt_loc_indiranagar', label: 'Indiranagar', waTitle: 'Indiranagar', score: 10 },
          { id: 'opt_loc_hebbal', label: 'Hebbal', waTitle: 'Hebbal', score: 10 },
          { id: 'opt_loc_open', label: 'Open to suggestions', waTitle: 'Open', score: 5 },
        ],
      },
      {
        id: 'q_timeline',
        key: 'timeline',
        shortLabel: 'Timeline',
        text: 'When are you planning to finalize?',
        options: [
          { id: 'opt_time_30', label: 'Within 30 days', waTitle: 'Within 30 days', score: 25, tag: 'Immediate Buyer' },
          { id: 'opt_time_90', label: '1 – 3 months', waTitle: '1–3 months', score: 18, tag: 'Near Term' },
          { id: 'opt_time_180', label: '3 – 6 months', waTitle: '3–6 months', score: 10 },
          { id: 'opt_time_later', label: 'After 6 months', waTitle: '6+ months', score: 3 },
        ],
      },
      {
        id: 'q_financing',
        key: 'financing',
        shortLabel: 'Payment Ready',
        text: 'How are you planning to fund the purchase?',
        options: [
          { id: 'opt_fin_self', label: 'Self-funded / Ready cash', waTitle: 'Self-funded', score: 10, tag: 'Cash Ready' },
          { id: 'opt_fin_pre', label: 'Home loan pre-approved', waTitle: 'Pre-approved Loan', score: 10, tag: 'Pre-approved' },
          { id: 'opt_fin_need', label: 'Will apply for loan', waTitle: 'Need Loan', score: 5 },
        ],
      },
    ],
  };

  const properties = [
    {
      id: 'prop_banyan_villas',
      title: 'The Banyan Courtyard Villas',
      type: 'Luxury Villa',
      config: '4 BHK Triplex',
      location: 'Sarjapur Road',
      zone: 'East',
      priceLakhs: 325,
      priceDisplay: '₹3.25 Cr',
      areaSqft: '3,640 sq.ft',
      reraId: 'PRM/KA/RERA/1251/446/PR/240219',
      status: 'Available',
      unitsLeft: 4,
      possession: 'Ready to Move',
      image: '/images/villa.jpg',
      highlights: ['Private plunge pool', 'Teak louvered courtyard', 'EV-ready 2-car porch'],
      brochureUrl: 'https://example.com/brochures/banyan-villas',
    },
    {
      id: 'prop_canopy_residences',
      title: 'Canopy Sky Residences',
      type: '3 BHK Apartment',
      config: '3 BHK + Study',
      location: 'Indiranagar',
      zone: 'Central',
      priceLakhs: 245,
      priceDisplay: '₹2.45 Cr',
      areaSqft: '2,180 sq.ft',
      reraId: 'PRM/KA/RERA/1251/446/PR/240504',
      status: 'Available',
      unitsLeft: 6,
      possession: 'Dec 2027',
      image: '/images/apartment.jpg',
      highlights: ['Corner park-facing tower', 'Travertine flooring', '300m to Metro station'],
      brochureUrl: 'https://example.com/brochures/canopy-residences',
    },
    {
      id: 'prop_veranda_heights',
      title: 'Meadow Greens Tower',
      type: '3 BHK Apartment',
      config: '3 BHK Smart',
      location: 'Whitefield',
      zone: 'East',
      priceLakhs: 148,
      priceDisplay: '₹1.48 Cr',
      areaSqft: '1,790 sq.ft',
      reraId: 'PRM/KA/RERA/1251/310/PR/231102',
      status: 'Available',
      unitsLeft: 11,
      possession: 'Ready to Move',
      image: '/images/tower.jpg',
      highlights: ['Landscaped sky balconies', 'Clubhouse & lap pool', 'Near ITPL corridor'],
      brochureUrl: 'https://example.com/brochures/meadow-greens',
    },
    {
      id: 'prop_horizon_penthouse',
      title: 'Horizon Terrace Penthouse',
      type: 'Penthouse / Duplex',
      config: '4 BHK Sky Duplex',
      location: 'Hebbal',
      zone: 'North',
      priceLakhs: 440,
      priceDisplay: '₹4.40 Cr',
      areaSqft: '4,250 sq.ft',
      reraId: 'PRM/KA/RERA/1251/309/PR/240812',
      status: 'Limited',
      unitsLeft: 2,
      possession: 'Jun 2027',
      image: '/images/penthouse.jpg',
      highlights: ['1,100 sq.ft private deck', 'Lake & skyline views', '20 mins to Airport'],
      brochureUrl: 'https://example.com/brochures/horizon-penthouse',
    },
    {
      id: 'prop_rain_tree_plots',
      title: 'Rain Tree Estate Plots',
      type: 'Gated Villa Plot',
      config: '2,400 sq.ft Corner Plot',
      location: 'Sarjapur Road',
      zone: 'East',
      priceLakhs: 86,
      priceDisplay: '₹86 L',
      areaSqft: '2,400 sq.ft',
      reraId: 'PRM/KA/RERA/1251/308/PR/240118',
      status: 'Available',
      unitsLeft: 9,
      possession: 'Immediate Registration',
      image: '/images/plot.jpg',
      highlights: ['Cobblestone avenues', 'Underground utilities', 'Clear A-Khata title'],
      brochureUrl: 'https://example.com/brochures/rain-tree-plots',
    },
  ];

  const leads = [
    {
      id: 'lead_101',
      name: 'Rohan Deshmukh',
      phone: '+91 98450 23194',
      email: 'rohan.deshmukh@gmail.com',
      source: 'instagram',
      campaign: 'IG Reel — Banyan Villas Tour',
      adName: 'Courtyard Pool Walkthrough 15s',
      stage: 'site_visit',
      tier: 'hot',
      score: 92,
      budgetLabel: '₹1.8 Cr – ₹3.5 Cr',
      budgetMaxLakhs: 350,
      propertyType: 'Luxury Villa',
      preferredLocation: 'Sarjapur Road',
      timeline: 'Within 30 days',
      financing: 'Home loan pre-approved',
      propertyInterestId: 'prop_banyan_villas',
      tags: ['Active Buyer', 'Luxury', 'Immediate Buyer', 'Pre-approved', 'Hot Lead'],
      unreadCount: 1,
      lastContactAt: hoursFromNow(-1.2),
      createdAt: daysAgo(2, 4),
      answers: {
        q_interest: 'opt_int_yes',
        q_budget: 'opt_bud_350l',
        q_type: 'opt_type_villa',
        q_location: 'opt_loc_sarjapur',
        q_timeline: 'opt_time_30',
        q_financing: 'opt_fin_pre',
      },
      messages: [
        {
          id: 'm_101_1',
          channel: 'instagram',
          direction: 'in',
          text: 'Loved the courtyard villa reel! What is the starting price?',
          createdAt: daysAgo(2, 4),
        },
        {
          id: 'm_101_2',
          channel: 'whatsapp',
          direction: 'out',
          deliveryMode: 'live',
          text: 'Hi Rohan! Sent you our quick 5-question check on WhatsApp so I can share the exact villa brochure & price sheet.',
          createdAt: daysAgo(2, 3.8),
        },
        {
          id: 'm_101_3',
          channel: 'whatsapp',
          direction: 'in',
          text: 'Completed questionnaire: Yes actively looking • ₹1.8–₹3.5 Cr • Luxury Villa • Sarjapur Road • Within 30 days • Pre-approved loan.',
          createdAt: daysAgo(2, 3.5),
        },
        {
          id: 'm_101_4',
          channel: 'whatsapp',
          direction: 'in',
          text: 'Can we schedule a family site visit this evening around 5:30 PM?',
          createdAt: hoursFromNow(-1.2),
        },
      ],
      notes: [
        {
          id: 'n_101_1',
          text: 'Spoke briefly — relocating from Pune next month. Wife prefers east-facing villa near Sarjapur international schools.',
          createdAt: daysAgo(1, 5),
        },
      ],
    },
    {
      id: 'lead_102',
      name: 'Priya Menon',
      phone: '+91 99001 44812',
      email: 'priya.menon@outlook.com',
      source: 'facebook',
      campaign: 'FB Lead Ad — Canopy Sky Indiranagar',
      adName: '3 BHK Park-Facing Carousel',
      stage: 'hot',
      tier: 'hot',
      score: 85,
      budgetLabel: '₹1.8 Cr – ₹3.5 Cr',
      budgetMaxLakhs: 350,
      propertyType: '3 BHK Apartment',
      preferredLocation: 'Indiranagar',
      timeline: 'Within 30 days',
      financing: 'Self-funded / Ready cash',
      propertyInterestId: 'prop_canopy_residences',
      tags: ['Active Buyer', 'Luxury', 'Immediate Buyer', 'Cash Ready', 'Hot Lead'],
      unreadCount: 0,
      lastContactAt: hoursFromNow(-3),
      createdAt: daysAgo(1, 6),
      answers: {
        q_interest: 'opt_int_yes',
        q_budget: 'opt_bud_350l',
        q_type: 'opt_type_3bhk',
        q_location: 'opt_loc_indiranagar',
        q_timeline: 'opt_time_30',
        q_financing: 'opt_fin_self',
      },
      messages: [
        {
          id: 'm_102_1',
          channel: 'facebook',
          direction: 'in',
          text: 'Submitted Facebook Lead Form for Canopy Sky Residences (Indiranagar).',
          createdAt: daysAgo(1, 6),
        },
        {
          id: 'm_102_2',
          channel: 'whatsapp',
          direction: 'out',
          deliveryMode: 'live',
          text: 'Hi Priya! Shared the 3 BHK corner floor plan & payment schedule. Would you like a walkthrough tomorrow?',
          createdAt: hoursFromNow(-3),
        },
      ],
      notes: [
        {
          id: 'n_102_1',
          text: 'Wants higher floor (10th+) with good cross ventilation.',
          createdAt: hoursFromNow(-2.5),
        },
      ],
    },
    {
      id: 'lead_103',
      name: 'Vikramjit Singh',
      phone: '+91 98862 71055',
      email: 'vikram.s@techworks.in',
      source: 'facebook',
      campaign: 'FB Lead Ad — Meadow Greens Ready 3 BHK',
      adName: 'No-GST Ready-to-Move Offer',
      stage: 'negotiation',
      tier: 'hot',
      score: 88,
      budgetLabel: '₹90L – ₹1.8 Cr',
      budgetMaxLakhs: 180,
      propertyType: '3 BHK Apartment',
      preferredLocation: 'Whitefield',
      timeline: 'Within 30 days',
      financing: 'Home loan pre-approved',
      propertyInterestId: 'prop_veranda_heights',
      tags: ['Active Buyer', 'Premium', 'Immediate Buyer', 'Pre-approved', 'Hot Lead'],
      unreadCount: 1,
      lastContactAt: hoursFromNow(-0.6),
      createdAt: daysAgo(5, 2),
      answers: {
        q_interest: 'opt_int_yes',
        q_budget: 'opt_bud_150l',
        q_type: 'opt_type_3bhk',
        q_location: 'opt_loc_whitefield',
        q_timeline: 'opt_time_30',
        q_financing: 'opt_fin_pre',
      },
      messages: [
        {
          id: 'm_103_1',
          channel: 'whatsapp',
          direction: 'in',
          text: 'We liked Unit B-704 during Sunday visit. If you can include covered parking + clubhouse waiver, we can pay booking token this week.',
          createdAt: hoursFromNow(-0.6),
        },
      ],
      notes: [
        {
          id: 'n_103_1',
          text: 'Get builder approval for ₹3.5L festival waiver before calling back.',
          createdAt: hoursFromNow(-0.4),
        },
      ],
    },
    {
      id: 'lead_104',
      name: 'Ananya Kulkarni',
      phone: '+91 97412 33089',
      email: 'ananya.k@designstudio.co',
      source: 'whatsapp',
      campaign: 'WA Click-to-Chat — Rain Tree Plots',
      adName: 'WhatsApp Number Banner',
      stage: 'warm',
      tier: 'warm',
      score: 58,
      budgetLabel: '₹60L – ₹90L',
      budgetMaxLakhs: 90,
      propertyType: 'Gated Villa Plot',
      preferredLocation: 'Sarjapur Road',
      timeline: '3 – 6 months',
      financing: 'Will apply for loan',
      propertyInterestId: 'prop_rain_tree_plots',
      tags: ['Explorer', 'Mid Segment', 'Warm Nurture'],
      unreadCount: 0,
      lastContactAt: daysAgo(1, 2),
      createdAt: daysAgo(3, 1),
      answers: {
        q_interest: 'opt_int_explore',
        q_budget: 'opt_bud_80l',
        q_type: 'opt_type_plot',
        q_location: 'opt_loc_sarjapur',
        q_timeline: 'opt_time_180',
        q_financing: 'opt_fin_need',
      },
      messages: [
        {
          id: 'm_104_1',
          channel: 'whatsapp',
          direction: 'in',
          text: 'Hi, saw your WhatsApp number on Instagram. Looking for an investment plot around Sarjapur.',
          createdAt: daysAgo(3, 1),
        },
        {
          id: 'm_104_2',
          channel: 'whatsapp',
          direction: 'out',
          deliveryMode: 'live',
          text: 'Sent you the layout map & A-Khata documents for Rain Tree Estate Plots. Planning to buy in 3–6 months — I will keep you updated on corner plot releases.',
          createdAt: daysAgo(1, 2),
        },
      ],
      notes: [],
    },
    {
      id: 'lead_105',
      name: 'Siddharth Rao',
      phone: '+91 98441 88201',
      email: 'sid.rao@icloud.com',
      source: 'instagram',
      campaign: 'IG Story Ad — Horizon Penthouse',
      adName: 'Dusk Terrace Reveal',
      stage: 'hot',
      tier: 'hot',
      score: 79,
      budgetLabel: '₹3.5 Cr+',
      budgetMaxLakhs: 900,
      propertyType: 'Penthouse / Duplex',
      preferredLocation: 'Hebbal',
      timeline: '1 – 3 months',
      financing: 'Self-funded / Ready cash',
      propertyInterestId: 'prop_horizon_penthouse',
      tags: ['Active Buyer', 'Ultra-Luxury', 'Near Term', 'Cash Ready', 'Hot Lead'],
      unreadCount: 0,
      lastContactAt: hoursFromNow(-7),
      createdAt: daysAgo(2, 10),
      answers: {
        q_interest: 'opt_int_yes',
        q_budget: 'opt_bud_500l',
        q_type: 'opt_type_penthouse',
        q_location: 'opt_loc_hebbal',
        q_timeline: 'opt_time_90',
        q_financing: 'opt_fin_self',
      },
      messages: [
        {
          id: 'm_105_1',
          channel: 'instagram',
          direction: 'in',
          text: 'Is the Hebbal penthouse terrace private or shared? Very interested.',
          createdAt: daysAgo(2, 10),
        },
        {
          id: 'm_105_2',
          channel: 'whatsapp',
          direction: 'out',
          deliveryMode: 'live',
          text: 'Hi Siddharth! 100% private 1,100 sq.ft terrace deck with lake views. Sharing the drone sunset video now.',
          createdAt: hoursFromNow(-7),
        },
      ],
      notes: [
        {
          id: 'n_105_1',
          text: 'NRI visiting from Singapore next week — wants private tour.',
          createdAt: hoursFromNow(-6.5),
        },
      ],
    },
    {
      id: 'lead_106',
      name: 'Kavita Sharma',
      phone: '+91 96114 50923',
      email: 'kavita.sharma88@gmail.com',
      source: 'facebook',
      campaign: 'FB Lead Ad — Meadow Greens Ready 3 BHK',
      adName: 'Whitefield Family Homes Video',
      stage: 'questionnaire_sent',
      tier: 'pending',
      score: 0,
      budgetLabel: '',
      budgetMaxLakhs: 0,
      propertyType: '3 BHK Apartment',
      preferredLocation: 'Whitefield',
      timeline: '',
      financing: '',
      propertyInterestId: 'prop_veranda_heights',
      tags: ['Awaiting Reply'],
      unreadCount: 0,
      lastContactAt: hoursFromNow(-18),
      createdAt: hoursFromNow(-19),
      answers: {},
      messages: [
        {
          id: 'm_106_1',
          channel: 'facebook',
          direction: 'in',
          text: 'Lead form submitted on Facebook: Kavita Sharma (Whitefield 3 BHK).',
          createdAt: hoursFromNow(-19),
        },
        {
          id: 'm_106_2',
          channel: 'whatsapp',
          direction: 'out',
          deliveryMode: 'simulated',
          text: 'Hi Kavita! Thanks for your interest in Meadow Greens Tower. Please reply to our quick 5-question check to receive exact unit pricing.',
          createdAt: hoursFromNow(-18),
        },
      ],
      notes: [],
    },
    {
      id: 'lead_107',
      name: 'Arjun Nair',
      phone: '+91 98807 62410',
      email: 'arjun.nair@finserve.in',
      source: 'instagram',
      campaign: 'IG Reel — Banyan Villas Tour',
      adName: 'Courtyard Pool Walkthrough 15s',
      stage: 'new',
      tier: 'pending',
      score: 0,
      budgetLabel: '',
      budgetMaxLakhs: 0,
      propertyType: '',
      preferredLocation: 'Open to suggestions',
      timeline: '',
      financing: '',
      propertyInterestId: null,
      tags: ['Fresh Meta Lead'],
      unreadCount: 1,
      lastContactAt: hoursFromNow(-0.4),
      createdAt: hoursFromNow(-0.4),
      answers: {},
      messages: [
        {
          id: 'm_107_1',
          channel: 'instagram',
          direction: 'in',
          text: 'Details please — saw your ad for villas in Bengaluru.',
          createdAt: hoursFromNow(-0.4),
        },
      ],
      notes: [],
    },
    {
      id: 'lead_108',
      name: 'Neha Verma',
      phone: '+91 97390 19842',
      email: 'neha.verma@gmail.com',
      source: 'facebook',
      campaign: 'FB Lead Ad — Canopy Sky Indiranagar',
      adName: '3 BHK Park-Facing Carousel',
      stage: 'warm',
      tier: 'warm',
      score: 56,
      budgetLabel: '₹90L – ₹1.8 Cr',
      budgetMaxLakhs: 180,
      propertyType: '3 BHK Apartment',
      preferredLocation: 'Whitefield',
      timeline: '1 – 3 months',
      financing: 'Will apply for loan',
      propertyInterestId: 'prop_veranda_heights',
      tags: ['Explorer', 'Premium', 'Near Term', 'Warm Nurture'],
      unreadCount: 0,
      lastContactAt: daysAgo(2, 1),
      createdAt: daysAgo(4, 3),
      answers: {
        q_interest: 'opt_int_explore',
        q_budget: 'opt_bud_150l',
        q_type: 'opt_type_3bhk',
        q_location: 'opt_loc_whitefield',
        q_timeline: 'opt_time_90',
        q_financing: 'opt_fin_need',
      },
      messages: [
        {
          id: 'm_108_1',
          channel: 'whatsapp',
          direction: 'in',
          text: 'Indiranagar is slightly above our budget, can you share 3 BHK options in Whitefield under ₹1.6 Cr?',
          createdAt: daysAgo(2, 1),
        },
      ],
      notes: [],
    },
    {
      id: 'lead_109',
      name: 'Manish Gupta',
      phone: '+91 95381 22476',
      email: 'manish.g@yahoo.com',
      source: 'facebook',
      campaign: 'FB Lead Ad — Rain Tree Plots',
      adName: 'Weekend Plot Drive Offer',
      stage: 'not_interested',
      tier: 'not_interested',
      score: 0,
      budgetLabel: '',
      budgetMaxLakhs: 0,
      propertyType: '',
      preferredLocation: '',
      timeline: '',
      financing: '',
      propertyInterestId: null,
      tags: ['Not Interested', 'Opted Out'],
      unreadCount: 0,
      lastContactAt: daysAgo(3, 5),
      createdAt: daysAgo(3, 6),
      answers: {
        q_interest: 'opt_int_no',
      },
      messages: [
        {
          id: 'm_109_1',
          channel: 'facebook',
          direction: 'in',
          text: 'Submitted Facebook Lead Form.',
          createdAt: daysAgo(3, 6),
        },
        {
          id: 'm_109_2',
          channel: 'whatsapp',
          direction: 'in',
          text: 'Not interested right now, clicked by mistake.',
          createdAt: daysAgo(3, 5),
        },
      ],
      notes: [],
    },
    {
      id: 'lead_110',
      name: 'Deepak Joshi',
      phone: '+91 98459 11408',
      email: 'deepak.joshi@gmail.com',
      source: 'whatsapp',
      campaign: 'WA Referral — Existing Client',
      adName: 'Direct WhatsApp Share',
      stage: 'closed_won',
      tier: 'hot',
      score: 94,
      budgetLabel: '₹1.8 Cr – ₹3.5 Cr',
      budgetMaxLakhs: 350,
      propertyType: '3 BHK Apartment',
      preferredLocation: 'Indiranagar',
      timeline: 'Within 30 days',
      financing: 'Home loan pre-approved',
      propertyInterestId: 'prop_canopy_residences',
      tags: ['Active Buyer', 'Hot Lead', 'Booked'],
      unreadCount: 0,
      lastContactAt: daysAgo(4, 1),
      createdAt: daysAgo(12, 0),
      answers: {
        q_interest: 'opt_int_yes',
        q_budget: 'opt_bud_350l',
        q_type: 'opt_type_3bhk',
        q_location: 'opt_loc_indiranagar',
        q_timeline: 'opt_time_30',
        q_financing: 'opt_fin_pre',
      },
      messages: [
        {
          id: 'm_110_1',
          channel: 'whatsapp',
          direction: 'in',
          text: 'Booking amount transferred! Thank you for the smooth walkthrough and paperwork.',
          createdAt: daysAgo(4, 1),
        },
      ],
      notes: [
        {
          id: 'n_110_1',
          text: 'Allotment letter signed for Unit A-1102 (₹2.45 Cr). Ask for referrals next month.',
          createdAt: daysAgo(4, 0.5),
        },
      ],
    },
  ];

  const reminders = [
    {
      id: 'rem_201',
      leadId: 'lead_103',
      title: 'Call Vikramjit with builder discount approval',
      type: 'call',
      priority: 'high',
      dueAt: hoursFromNow(-1.5), // Overdue
      note: 'Confirm covered parking + clubhouse waiver for Unit B-704.',
      completed: false,
      createdAt: hoursFromNow(-6),
    },
    {
      id: 'rem_202',
      leadId: 'lead_101',
      title: 'Confirm 5:30 PM family site visit at Banyan Villas',
      type: 'site_visit',
      priority: 'high',
      dueAt: hoursFromNow(1.5), // Due Today
      note: 'Share Google Maps pin + gate pass code on WhatsApp.',
      completed: false,
      createdAt: daysAgo(1, 2),
    },
    {
      id: 'rem_203',
      leadId: 'lead_107',
      title: 'Send WhatsApp questionnaire to fresh IG lead Arjun',
      type: 'whatsapp',
      priority: 'high',
      dueAt: hoursFromNow(0.5), // Due Today
      note: 'Qualify budget, locality & timeline before pitching villas.',
      completed: false,
      createdAt: hoursFromNow(-0.3),
    },
    {
      id: 'rem_204',
      leadId: 'lead_102',
      title: 'Share Canopy Sky 10th-floor cost sheet',
      type: 'whatsapp',
      priority: 'medium',
      dueAt: hoursFromNow(3.5), // Due Today
      note: 'Priya specifically asked for higher-floor corner unit.',
      completed: false,
      createdAt: hoursFromNow(-2.5),
    },
    {
      id: 'rem_205',
      leadId: 'lead_106',
      title: 'Nudge Kavita — questionnaire unanswered (24h)',
      type: 'follow_up',
      priority: 'low',
      dueAt: hoursFromNow(-0.4), // Overdue
      note: 'Send friendly short reminder asking just budget & preferred date.',
      completed: false,
      createdAt: hoursFromNow(-18),
    },
    {
      id: 'rem_206',
      leadId: 'lead_105',
      title: 'Schedule private penthouse tour for Siddharth',
      type: 'call',
      priority: 'medium',
      dueAt: hoursFromNow(22), // Tomorrow
      note: 'Confirm arrival date from Singapore.',
      completed: false,
      createdAt: hoursFromNow(-6),
    },
    {
      id: 'rem_207',
      leadId: 'lead_108',
      title: 'Send Whitefield 3 BHK shortlist under ₹1.6 Cr',
      type: 'whatsapp',
      priority: 'medium',
      dueAt: hoursFromNow(28), // Tomorrow
      note: 'Pitch Meadow Greens Tower ready-to-move units.',
      completed: false,
      createdAt: daysAgo(1, 3),
    },
    {
      id: 'rem_208',
      leadId: 'lead_104',
      title: 'Share Rain Tree Plots weekend drive invite',
      type: 'follow_up',
      priority: 'low',
      dueAt: hoursFromNow(72), // This Week
      note: 'Warm nurture check-in.',
      completed: false,
      createdAt: daysAgo(1, 0),
    },
  ];

  const config = {
    agent: {
      name: 'Deepika',
      agency: 'Deepika Realities',
      whatsappNumber: '+91 98450 00123',
      city: 'Bengaluru',
      currency: 'INR',
    },
    meta: {
      verifyToken: 'deepika_meta_' + crypto.randomBytes(4).toString('hex'),
      pageId: '',
      instagramAccountId: '',
      appSecret: '',
      accessToken: '',
      connectedFacebook: false,
      connectedInstagram: false,
    },
    whatsapp: {
      phoneNumberId: '',
      businessAccountId: '',
      accessToken: '',
      connected: false,
      defaultTemplate: 'property_qualification_v1',
    },
  };

  const webhookLogs = [
    {
      id: uid('wh'),
      source: 'instagram',
      kind: 'lead',
      summary: 'Incoming IG Reel lead: Arjun Nair (Banyan Villas)',
      status: 'processed',
      createdAt: hoursFromNow(-0.4),
    },
    {
      id: uid('wh'),
      source: 'whatsapp',
      kind: 'message',
      summary: 'Incoming WhatsApp reply from Vikramjit Singh (Unit B-704)',
      status: 'processed',
      createdAt: hoursFromNow(-0.6),
    },
    {
      id: uid('wh'),
      source: 'facebook',
      kind: 'lead',
      summary: 'Incoming FB Lead Ad: Kavita Sharma → Questionnaire sent',
      status: 'processed',
      createdAt: hoursFromNow(-19),
    },
  ];

  const templates = [
    {
      id: 'tpl_brochure',
      name: 'Send Brochure & Price Sheet',
      channel: 'whatsapp',
      body: 'Hi {{name}}, sharing the latest brochure, floor plans, and all-inclusive price sheet for {{property}}. Would you like me to reserve a site visit slot this week?',
    },
    {
      id: 'tpl_visit',
      name: 'Confirm Site Visit',
      channel: 'whatsapp',
      body: 'Hi {{name}}, looking forward to hosting you at {{property}}! I have blocked your visit slot. Reply YES and I will share the Google Maps location pin & visitor pass.',
    },
    {
      id: 'tpl_nudge',
      name: 'Gentle Questionnaire Nudge',
      channel: 'whatsapp',
      body: 'Hi {{name}}, just checking in! If you share your approximate budget and preferred locality, I can send 2–3 exact matching options with zero spam.',
    },
    {
      id: 'tpl_ig_handoff',
      name: 'Instagram → WhatsApp Handoff',
      channel: 'instagram',
      body: 'Thanks for reaching out, {{name}}! I can share the floor plan PDF and walkthrough video right away on WhatsApp ({{agent_wa}}) — just message "Hi" or drop your number here.',
    },
  ];

  return {
    metaInfo: {
      schemaVersion: 1,
      seededAt: new Date().toISOString(),
    },
    config,
    questionnaire,
    properties,
    leads,
    reminders,
    templates,
    webhookLogs,
  };
}

let cache = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore() {
  if (cache) return cache;
  ensureDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      cache = JSON.parse(raw);
      return cache;
    } catch {
      // Fall back to fresh seed if corrupted
    }
  }
  cache = createSeedData();
  saveStore(cache);
  return cache;
}

function saveStore(data = cache) {
  ensureDir();
  const tmpPath = STORE_PATH + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
  cache = data;
}

function resetStore() {
  cache = createSeedData();
  saveStore(cache);
  return cache;
}

function maskSecret(str) {
  if (!str) return '';
  if (str.length <= 6) return '••••••';
  return '••••••••' + str.slice(-4);
}

function sanitizeConfig(config) {
  return {
    agent: { ...config.agent },
    meta: {
      verifyToken: config.meta.verifyToken,
      pageId: config.meta.pageId,
      instagramAccountId: config.meta.instagramAccountId,
      connectedFacebook: Boolean(config.meta.connectedFacebook),
      connectedInstagram: Boolean(config.meta.connectedInstagram),
      hasAccessToken: Boolean(config.meta.accessToken),
      accessTokenMasked: maskSecret(config.meta.accessToken),
      hasAppSecret: Boolean(config.meta.appSecret),
      appSecretMasked: maskSecret(config.meta.appSecret),
    },
    whatsapp: {
      phoneNumberId: config.whatsapp.phoneNumberId,
      businessAccountId: config.whatsapp.businessAccountId,
      connected: Boolean(config.whatsapp.connected),
      defaultTemplate: config.whatsapp.defaultTemplate,
      hasAccessToken: Boolean(config.whatsapp.accessToken),
      accessTokenMasked: maskSecret(config.whatsapp.accessToken),
    },
  };
}

function addWebhookLog(store, entry) {
  store.webhookLogs.unshift({
    id: uid('wh'),
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (store.webhookLogs.length > 60) {
    store.webhookLogs = store.webhookLogs.slice(0, 60);
  }
}

module.exports = {
  uid,
  createSeedData,
  loadStore,
  saveStore,
  resetStore,
  sanitizeConfig,
  addWebhookLog,
  STORE_PATH,
};
