import { api, esc } from '../api.js';
import { openNewPropertyModal, openPhotoGalleryModal, showToast } from '../components/modals.js';

let typeFilter = 'all';

export function renderProperties(container, app) {
  const leads = app.state.leads || [];
  const props = (app.state.properties || []).filter(
    (p) => typeFilter === 'all' || p.type === typeFilter
  );

  const types = Array.from(new Set((app.state.properties || []).map((p) => p.type)));

  container.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <select class="select" id="prop-type-filter" style="width:auto;height:34px;padding:4px 10px;">
          <option value="all" ${typeFilter === 'all' ? 'selected' : ''}>All Property Types</option>
          ${types.map((t) => `<option value="${esc(t)}" ${typeFilter === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
        </select>
        <span class="muted" style="font-size:12.5px;">${props.length} active listings</span>
      </div>
      <button class="btn btn-primary btn-sm" id="prop-add-btn">+ Add Listing</button>
    </div>

    <div class="prop-grid">
      ${props
        .map((p) => {
          const photoCount = Array.isArray(p.images) ? p.images.length : 1;
          const matchedLeads = leads.filter(
            (l) =>
              l.stage !== 'not_interested' &&
              (l.propertyInterestId === p.id ||
                (l.preferredLocation &&
                  l.preferredLocation.toLowerCase() === p.location.toLowerCase()))
          );
          return `
            <article class="prop-card">
              <div class="prop-img-wrap" data-view-photos="${esc(p.id)}" title="Click to view photos">
                <img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy" />
                <span class="prop-status-chip">${esc(p.status)} · ${p.unitsLeft} left</span>
                ${photoCount > 1 ? `<span class="prop-photo-count">${photoCount} photos</span>` : ''}
                <span class="prop-price-chip">${esc(p.priceDisplay)}</span>
              </div>
              <div class="prop-body">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                  <div>
                    <h3 class="prop-title">${esc(p.title)}</h3>
                    <div class="muted" style="font-size:12.5px;">${esc(p.location)} · ${esc(p.config)}</div>
                  </div>
                </div>
                <div class="prop-specs">
                  <span class="tag-chip">${esc(p.type)}</span>
                  <span class="tag-chip mono">${esc(p.areaSqft)}</span>
                  <span class="tag-chip">${esc(p.possession)}</span>
                </div>
                <div class="prop-tags">
                  ${(p.highlights || []).map((h) => `<span style="font-size:11.5px;color:var(--ink-secondary);">• ${esc(h)}</span>`).join(' ')}
                </div>
                <div class="muted mono" style="font-size:10.5px;">RERA: ${esc(p.reraId)}</div>
                <div class="prop-foot">
                  <div style="font-size:12px;">
                    <strong style="color:var(--primary);">${matchedLeads.length}</strong> interested lead${matchedLeads.length === 1 ? '' : 's'}
                  </div>
                  <div style="display:flex;gap:6px;">
                    ${
                      matchedLeads[0]
                        ? `<button class="btn btn-secondary btn-xs" data-open-lead="${esc(matchedLeads[0].id)}">Top Lead</button>`
                        : ''
                    }
                    <button class="btn btn-ghost btn-xs" data-del-prop="${esc(p.id)}" title="Remove listing">Remove</button>
                  </div>
                </div>
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;

  container.querySelector('#prop-type-filter').addEventListener('change', (e) => {
    typeFilter = e.target.value;
    renderProperties(container, app);
  });

  container.querySelector('#prop-add-btn').addEventListener('click', () => openNewPropertyModal(app));

  container.querySelectorAll('[data-view-photos]').forEach((wrap) => {
    wrap.addEventListener('click', () => {
      const prop = app.state.properties.find((p) => p.id === wrap.dataset.viewPhotos);
      if (prop) openPhotoGalleryModal(prop);
    });
  });

  container.querySelectorAll('[data-open-lead]').forEach((btn) => {
    btn.addEventListener('click', () => app.openLeadDrawer(btn.dataset.openLead, 'matches'));
  });

  container.querySelectorAll('[data-del-prop]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Remove this property listing from the catalog?')) return;
      try {
        await api(`/api/properties/${encodeURIComponent(btn.dataset.delProp)}`, { method: 'DELETE' });
        app.state.properties = app.state.properties.filter((p) => p.id !== btn.dataset.delProp);
        renderProperties(container, app);
        showToast('Listing removed');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}
