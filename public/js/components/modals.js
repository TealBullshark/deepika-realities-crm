import { api, esc, toLocalDatetimeInput, STAGES } from '../api.js';

export function showToast(message, type = 'success') {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  }, 3400);
}

export function closeModal() {
  const backdrop = document.getElementById('modal-backdrop');
  if (backdrop) backdrop.hidden = true;
}

export function openModal(title, bodyHtml, footHtml = '', onMount = null) {
  const backdrop = document.getElementById('modal-backdrop');
  const dialog = document.getElementById('modal-dialog');
  dialog.innerHTML = `
    <div class="modal-head">
      <h2>${esc(title)}</h2>
      <button class="icon-btn" id="modal-close-x" aria-label="Close modal">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
      </button>
    </div>
    <div class="modal-body">${bodyHtml}</div>
    ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
  `;
  backdrop.hidden = false;
  dialog.querySelector('#modal-close-x')?.addEventListener('click', closeModal);
  backdrop.onclick = (e) => {
    if (e.target === backdrop) closeModal();
  };
  if (typeof onMount === 'function') onMount(dialog);
}

export function openNewLeadModal(app) {
  const props = app.state.properties || [];
  openModal(
    'Add New Real Estate Lead',
    `
      <form id="form-new-lead" class="form-grid">
        <div class="field">
          <label for="nl-name">Full Name *</label>
          <input class="input" id="nl-name" name="name" required placeholder="e.g., Suresh Reddy" />
        </div>
        <div class="field">
          <label for="nl-phone">WhatsApp / Phone *</label>
          <input class="input" id="nl-phone" name="phone" required placeholder="+91 98450 12345" />
        </div>
        <div class="field">
          <label for="nl-email">Email</label>
          <input class="input" id="nl-email" name="email" type="email" placeholder="suresh@email.com" />
        </div>
        <div class="field">
          <label for="nl-source">Source Channel</label>
          <select class="select" id="nl-source" name="source">
            <option value="facebook">Facebook Lead Ad</option>
            <option value="instagram">Instagram Ad / DM</option>
            <option value="whatsapp">WhatsApp Inbound</option>
            <option value="manual">Direct / Referral</option>
          </select>
        </div>
        <div class="field">
          <label for="nl-campaign">Ad Campaign / Source Note</label>
          <input class="input" id="nl-campaign" name="campaign" placeholder="e.g., FB Ad — Banyan Villas" />
        </div>
        <div class="field">
          <label for="nl-stage">Starting Stage</label>
          <select class="select" id="nl-stage" name="stage">
            ${STAGES.map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="nl-location">Preferred Locality</label>
          <input class="input" id="nl-location" name="preferredLocation" placeholder="e.g., Whitefield, Sarjapur" />
        </div>
        <div class="field">
          <label for="nl-budget">Budget Range</label>
          <input class="input" id="nl-budget" name="budgetLabel" placeholder="e.g., ₹1.8 Cr – ₹3.5 Cr" />
        </div>
        <div class="field form-span-2">
          <label for="nl-prop">Interested Property</label>
          <select class="select" id="nl-prop" name="propertyInterestId">
            <option value="">Not assigned yet</option>
            ${props.map((p) => `<option value="${esc(p.id)}">${esc(p.title)} (${esc(p.priceDisplay)})</option>`).join('')}
          </select>
        </div>
        <div class="field form-span-2">
          <label for="nl-note">Initial Notes</label>
          <textarea class="textarea" id="nl-note" name="initialNote" placeholder="Key requirements, preferred call time, etc."></textarea>
        </div>
      </form>
    `,
    `
      <button class="btn btn-secondary" type="button" id="nl-cancel">Cancel</button>
      <button class="btn btn-primary" type="submit" form="form-new-lead">Create Lead &amp; Set Reminder</button>
    `,
    (dialog) => {
      dialog.querySelector('#nl-cancel').addEventListener('click', closeModal);
      dialog.querySelector('#form-new-lead').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = Object.fromEntries(fd.entries());
        try {
          const data = await api('/api/leads', { method: 'POST', body });
          app.state.leads.unshift(data.lead);
          app.state.stats = data.stats;
          // Refresh reminders because server auto-creates initial outreach reminder
          const remData = await api('/api/reminders');
          app.state.reminders = remData.reminders;
          closeModal();
          app.render();
          showToast(`Added ${data.lead.name} with outreach reminder`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  );
}

export function openNewReminderModal(app, defaultLeadId = '') {
  const leads = app.state.leads || [];
  openModal(
    'Schedule Lead Reminder',
    `
      <form id="form-new-rem" class="form-grid">
        <div class="field form-span-2">
          <label for="nr-lead">Linked Lead</label>
          <select class="select" id="nr-lead" name="leadId">
            <option value="">General task (no lead)</option>
            ${leads
              .map(
                (l) =>
                  `<option value="${esc(l.id)}" ${l.id === defaultLeadId ? 'selected' : ''}>${esc(l.name)} — ${esc(l.phone)}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="field form-span-2">
          <label for="nr-title">Reminder Title *</label>
          <input class="input" id="nr-title" name="title" required placeholder="e.g., Follow up on brochure & confirm Sunday visit" />
        </div>
        <div class="field">
          <label for="nr-type">Action Type</label>
          <select class="select" id="nr-type" name="type">
            <option value="call">Phone Call</option>
            <option value="whatsapp">WhatsApp Message</option>
            <option value="site_visit">Property Site Visit</option>
            <option value="follow_up">General Follow-up</option>
          </select>
        </div>
        <div class="field">
          <label for="nr-priority">Priority</label>
          <select class="select" id="nr-priority" name="priority">
            <option value="high">High (Hot lead / urgent)</option>
            <option value="medium" selected>Medium</option>
            <option value="low">Low (Warm nurture)</option>
          </select>
        </div>
        <div class="field form-span-2">
          <label for="nr-due">Due Date &amp; Time *</label>
          <input class="input" id="nr-due" name="dueAt" type="datetime-local" required value="${toLocalDatetimeInput()}" />
        </div>
        <div class="field form-span-2">
          <label for="nr-note">Notes</label>
          <textarea class="textarea" id="nr-note" name="note" placeholder="What to discuss or send…"></textarea>
        </div>
      </form>
    `,
    `
      <button class="btn btn-secondary" type="button" id="nr-cancel">Cancel</button>
      <button class="btn btn-primary" type="submit" form="form-new-rem">Save Reminder</button>
    `,
    (dialog) => {
      dialog.querySelector('#nr-cancel').addEventListener('click', closeModal);
      dialog.querySelector('#form-new-rem').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = Object.fromEntries(fd.entries());
        try {
          const data = await api('/api/reminders', { method: 'POST', body });
          app.state.reminders.unshift(data.reminder);
          app.state.stats = data.stats;
          closeModal();
          app.render();
          if (app.activeDrawerLeadId) app.openLeadDrawer(app.activeDrawerLeadId);
          showToast('Reminder scheduled');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  );
}

function compressImageFile(file, maxDim = 1024, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function openPhotoGalleryModal(prop) {
  const photos = Array.isArray(prop.images) && prop.images.length > 0 ? prop.images : [prop.image];
  let idx = 0;
  openModal(
    `${prop.title} (${photos.length} photo${photos.length === 1 ? '' : 's'})`,
    `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="position:relative;border-radius:10px;overflow:hidden;background:var(--bg-muted);aspect-ratio:16/10;">
          <img id="gal-main-img" src="${esc(photos[0])}" alt="${esc(prop.title)}" style="width:100%;height:100%;object-fit:cover;display:block;" />
          ${
            photos.length > 1
              ? `<button type="button" class="btn btn-secondary btn-xs" id="gal-prev" style="position:absolute;left:10px;top:50%;transform:translateY(-50%);">‹ Prev</button>
                 <button type="button" class="btn btn-secondary btn-xs" id="gal-next" style="position:absolute;right:10px;top:50%;transform:translateY(-50%);">Next ›</button>`
              : ''
          }
        </div>
        <div id="gal-counter" class="muted mono" style="font-size:11.5px;text-align:center;">1 / ${photos.length}</div>
        ${
          photos.length > 1
            ? `<div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;">
                ${photos
                  .map(
                    (src, i) =>
                      `<img data-gal-thumb="${i}" src="${esc(src)}" alt="Photo ${i + 1}" style="width:74px;height:52px;object-fit:cover;border-radius:7px;cursor:pointer;border:2px solid ${i === 0 ? 'var(--primary)' : 'transparent'};flex-shrink:0;" />`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>
    `,
    `<button class="btn btn-secondary" type="button" id="gal-close">Close</button>`,
    (dialog) => {
      const mainImg = dialog.querySelector('#gal-main-img');
      const counter = dialog.querySelector('#gal-counter');
      const show = (nextIdx) => {
        idx = (nextIdx + photos.length) % photos.length;
        mainImg.src = photos[idx];
        counter.textContent = `${idx + 1} / ${photos.length}`;
        dialog.querySelectorAll('[data-gal-thumb]').forEach((t, i) => {
          t.style.borderColor = i === idx ? 'var(--primary)' : 'transparent';
        });
      };
      dialog.querySelector('#gal-prev')?.addEventListener('click', () => show(idx - 1));
      dialog.querySelector('#gal-next')?.addEventListener('click', () => show(idx + 1));
      dialog.querySelectorAll('[data-gal-thumb]').forEach((t) => {
        t.addEventListener('click', () => show(Number(t.dataset.galThumb)));
      });
      dialog.querySelector('#gal-close').addEventListener('click', closeModal);
    }
  );
}

export function openNewPropertyModal(app) {
  let uploadedPhotos = [];
  openModal(
    'Add Property Listing',
    `
      <form id="form-new-prop" class="form-grid">
        <div class="field form-span-2">
          <label for="np-files">Property Pictures (upload one or multiple)</label>
          <div class="upload-dropzone" id="np-dropzone">
            <input type="file" id="np-files" accept="image/*" multiple hidden />
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="width:24px;height:24px;color:var(--primary);"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
            <div style="font-weight:600;font-size:13px;">Click to upload photos or drag &amp; drop</div>
            <div class="muted" style="font-size:11.5px;">JPG, PNG, WebP · Auto-compressed · First photo becomes the cover</div>
            <button type="button" class="btn btn-secondary btn-sm" id="np-upload-btn" style="margin-top:4px;">Choose Pictures</button>
          </div>
          <div class="upload-previews" id="np-previews" hidden></div>
        </div>

        <div class="field form-span-2">
          <label for="np-title">Project / Property Title *</label>
          <input class="input" id="np-title" name="title" required placeholder="e.g., Oakwood Courtyard Residences" />
        </div>
        <div class="field">
          <label for="np-type">Property Type</label>
          <select class="select" id="np-type" name="type">
            <option value="3 BHK Apartment">3 BHK Apartment</option>
            <option value="Luxury Villa">Luxury Villa</option>
            <option value="Penthouse / Duplex">Penthouse / Duplex</option>
            <option value="Gated Villa Plot">Gated Villa Plot</option>
          </select>
        </div>
        <div class="field">
          <label for="np-config">Configuration</label>
          <input class="input" id="np-config" name="config" placeholder="e.g., 3 BHK + Study" />
        </div>
        <div class="field">
          <label for="np-loc">Locality</label>
          <input class="input" id="np-loc" name="location" placeholder="e.g., Whitefield" />
        </div>
        <div class="field">
          <label for="np-price">Price (in ₹ Lakhs) *</label>
          <input class="input" id="np-price" name="priceLakhs" type="number" min="10" required placeholder="165" />
        </div>
        <div class="field">
          <label for="np-area">Built-up / Plot Area</label>
          <input class="input" id="np-area" name="areaSqft" placeholder="e.g., 1,920 sq.ft" />
        </div>
        <div class="field">
          <label for="np-units">Units Available</label>
          <input class="input" id="np-units" name="unitsLeft" type="number" min="0" value="5" />
        </div>
        <div class="field">
          <label for="np-poss">Possession</label>
          <input class="input" id="np-poss" name="possession" placeholder="Ready to Move / Dec 2027" />
        </div>
        <div class="field">
          <label for="np-img">Fallback Style (if no upload)</label>
          <select class="select" id="np-img" name="image">
            <option value="/images/apartment.jpg">Modern Apartment Interior</option>
            <option value="/images/villa.jpg">Luxury Courtyard Villa</option>
            <option value="/images/tower.jpg">Gated Residential Tower</option>
            <option value="/images/penthouse.jpg">Penthouse Terrace Dusk</option>
            <option value="/images/plot.jpg">Gated Villa Plot Community</option>
          </select>
        </div>
        <div class="field form-span-2">
          <label for="np-high">Highlights (comma-separated)</label>
          <input class="input" id="np-high" name="highlights" placeholder="East-facing, Private balcony, Close to Metro" />
        </div>
      </form>
    `,
    `
      <button class="btn btn-secondary" type="button" id="np-cancel">Cancel</button>
      <button class="btn btn-primary" type="submit" form="form-new-prop">Add Listing</button>
    `,
    (dialog) => {
      const fileInput = dialog.querySelector('#np-files');
      const dropzone = dialog.querySelector('#np-dropzone');
      const uploadBtn = dialog.querySelector('#np-upload-btn');
      const previews = dialog.querySelector('#np-previews');

      const renderPreviews = () => {
        if (uploadedPhotos.length === 0) {
          previews.hidden = true;
          previews.innerHTML = '';
          return;
        }
        previews.hidden = false;
        previews.innerHTML = uploadedPhotos
          .map(
            (src, i) => `
            <div class="upload-thumb ${i === 0 ? 'is-cover' : ''}" data-cover-idx="${i}" title="${i === 0 ? 'Cover photo' : 'Click to set as cover'}">
              <img src="${esc(src)}" alt="Preview ${i + 1}" />
              ${i === 0 ? `<span class="upload-cover-badge">Cover</span>` : ''}
              <button type="button" class="upload-remove" data-rm-idx="${i}" aria-label="Remove photo">×</button>
            </div>
          `
          )
          .join('');
        previews.querySelectorAll('[data-rm-idx]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            uploadedPhotos.splice(Number(btn.dataset.rmIdx), 1);
            renderPreviews();
          });
        });
        previews.querySelectorAll('[data-cover-idx]').forEach((tile) => {
          tile.addEventListener('click', () => {
            const idx = Number(tile.dataset.coverIdx);
            if (idx === 0) return;
            const [picked] = uploadedPhotos.splice(idx, 1);
            uploadedPhotos.unshift(picked);
            renderPreviews();
          });
        });
      };

      const handleFiles = async (fileList) => {
        const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
        if (files.length === 0) return;
        const remaining = Math.max(0, 8 - uploadedPhotos.length);
        const batch = files.slice(0, remaining);
        if (files.length > remaining) {
          showToast('Up to 8 photos per listing', 'info');
        }
        uploadBtn.disabled = true;
        uploadBtn.textContent = 'Processing…';
        try {
          for (const f of batch) {
            const compressed = await compressImageFile(f);
            uploadedPhotos.push(compressed);
          }
          renderPreviews();
        } catch (err) {
          showToast(err.message || 'Could not process image', 'error');
        } finally {
          uploadBtn.disabled = false;
          uploadBtn.textContent = 'Choose Pictures';
          fileInput.value = '';
        }
      };

      uploadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput.click();
      });
      dropzone.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => handleFiles(fileInput.files));
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('drag-over');
      });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('drag-over');
        handleFiles(e.dataTransfer?.files);
      });

      dialog.querySelector('#np-cancel').addEventListener('click', closeModal);
      dialog.querySelector('#form-new-prop').addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.target).entries());
        if (uploadedPhotos.length > 0) {
          body.image = uploadedPhotos[0];
          body.images = uploadedPhotos;
        } else {
          body.images = [body.image];
        }
        try {
          const data = await api('/api/properties', { method: 'POST', body });
          app.state.properties.unshift(data.property);
          closeModal();
          app.render();
          showToast(`Added "${data.property.title}"${uploadedPhotos.length ? ` with ${uploadedPhotos.length} photo${uploadedPhotos.length === 1 ? '' : 's'}` : ''}`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  );
}

export function openSimulateMetaLeadModal(app) {
  const presets = [
    { name: 'Meera Krishnan', phone: '+91 98451 67231', source: 'instagram', campaign: 'IG Reel — Banyan Villas Tour', location: 'Sarjapur Road', budget: '₹1.8 Cr – ₹3.5 Cr' },
    { name: 'Karan Malhotra', phone: '+91 99002 55418', source: 'facebook', campaign: 'FB Lead Ad — Canopy Sky Indiranagar', location: 'Indiranagar', budget: '₹1.8 Cr – ₹3.5 Cr' },
    { name: 'Divya Shetty', phone: '+91 97415 88920', source: 'facebook', campaign: 'FB Lead Ad — Meadow Greens Ready 3 BHK', location: 'Whitefield', budget: '₹90L – ₹1.8 Cr' },
  ];
  const pick = presets[Math.floor(Math.random() * presets.length)];
  const randomPhone = `+91 98${Math.floor(100 + Math.random() * 899)} ${Math.floor(10000 + Math.random() * 89999)}`;

  openModal(
    'Simulate Meta Ad Lead Webhook',
    `
      <p class="secondary" style="margin-top:0;font-size:12.5px;">
        Fires a real <code>POST /api/webhooks/meta</code> request just like Facebook Lead Ads or Instagram Ads. It creates the lead, logs the webhook event, auto-sends your WhatsApp questionnaire (simulated unless Cloud API keys are added), and sets a 2-hour follow-up reminder.
      </p>
      <form id="form-sim-lead" class="form-grid">
        <div class="field">
          <label for="sl-source">Meta Source</label>
          <select class="select" id="sl-source" name="source">
            <option value="facebook" ${pick.source === 'facebook' ? 'selected' : ''}>Facebook Lead Ad</option>
            <option value="instagram" ${pick.source === 'instagram' ? 'selected' : ''}>Instagram Lead Ad / Reel</option>
          </select>
        </div>
        <div class="field">
          <label for="sl-name">Lead Name</label>
          <input class="input" id="sl-name" name="name" required value="${esc(pick.name)}" />
        </div>
        <div class="field">
          <label for="sl-phone">Phone (WhatsApp)</label>
          <input class="input" id="sl-phone" name="phone" required value="${esc(randomPhone)}" />
        </div>
        <div class="field">
          <label for="sl-loc">City / Locality</label>
          <input class="input" id="sl-loc" name="location" value="${esc(pick.location)}" />
        </div>
        <div class="field form-span-2">
          <label for="sl-campaign">Campaign Name</label>
          <input class="input" id="sl-campaign" name="campaign" value="${esc(pick.campaign)}" />
        </div>
      </form>
    `,
    `
      <button class="btn btn-secondary" type="button" id="sl-cancel">Cancel</button>
      <button class="btn btn-primary" type="submit" form="form-sim-lead">Fire Webhook Now</button>
    `,
    (dialog) => {
      dialog.querySelector('#sl-cancel').addEventListener('click', closeModal);
      dialog.querySelector('#form-sim-lead').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target).entries());
        try {
          await api('/api/webhooks/meta', {
            method: 'POST',
            body: {
              object: fd.source === 'instagram' ? 'instagram' : 'page',
              entry: [
                {
                  changes: [
                    {
                      field: 'leadgen',
                      value: {
                        platform: fd.source === 'instagram' ? 'ig' : 'fb',
                        leadgen_id: 'sim_' + Date.now(),
                        campaign_name: fd.campaign,
                        field_data: [
                          { name: 'full_name', values: [fd.name] },
                          { name: 'phone_number', values: [fd.phone] },
                          { name: 'city', values: [fd.location] },
                        ],
                      },
                    },
                  ],
                },
              ],
            },
          });
          await app.refreshBootstrap();
          closeModal();
          app.render();
          showToast(`Webhook captured ${fd.name} from ${fd.source === 'instagram' ? 'Instagram' : 'Facebook'}!`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  );
}
