document.addEventListener('DOMContentLoaded', () => {
  // Initialize Lucide Icons
  lucide.createIcons();

  const searchForm = document.getElementById('searchForm');
  const areaInput = document.getElementById('areaInput');
  const maxResultsInput = document.getElementById('maxResultsInput');
  const openaiToggle = document.getElementById('openaiToggle');
  const searchBtn = document.getElementById('searchBtn');

  const progressSection = document.getElementById('progressSection');
  const currentStatusText = document.getElementById('currentStatusText');
  const errorAlert = document.getElementById('errorAlert');
  const errorMessage = document.getElementById('errorMessage');
  const resultsSection = document.getElementById('resultsSection');
  const resultsHeading = document.getElementById('resultsHeading');
  const resultsSubheading = document.getElementById('resultsSubheading');
  const leadsTableBody = document.getElementById('leadsTableBody');
  const emptyState = document.getElementById('emptyState');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const copyCsvBtn = document.getElementById('copyCsvBtn');

  // Pipeline step elements
  const steps = {
    geocode: document.getElementById('step-geocode'),
    queries: document.getElementById('step-queries'),
    search: document.getElementById('step-search'),
    details: document.getElementById('step-details'),
    enrich: document.getElementById('step-enrich')
  };

  let progressInterval = null;
  let simulatedSeconds = 0;

  // Handles Form Submission
  searchForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const area = areaInput.value.trim();
    const maxResults = parseInt(maxResultsInput.value) || 50;
    const useOpenAI = openaiToggle.checked;

    if (!area) return;

    // Reset UI state
    errorAlert.classList.add('hidden');
    resultsSection.classList.add('hidden');
    emptyState.classList.add('hidden');
    progressSection.classList.remove('hidden');
    searchBtn.disabled = true;

    // Reset all step styles
    Object.values(steps).forEach(step => {
      step.className = 'step';
    });

    // Start progress simulation
    startProgressSimulation(useOpenAI);

    try {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ area, maxResults, useOpenAI })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to complete search query.');
      }

      // Complete all steps immediately upon success
      completeAllSteps(useOpenAI);
      setTimeout(() => {
        progressSection.classList.add('hidden');
        displayResults(data);
        searchBtn.disabled = false;
      }, 800);

    } catch (err) {
      console.error(err);
      stopProgressSimulation();
      progressSection.classList.add('hidden');
      errorAlert.classList.remove('hidden');
      errorMessage.textContent = err.message || 'An unexpected error occurred. Please verify your internet connection and API keys.';
      searchBtn.disabled = false;
    }
  });

  // Handle Export CSV
  exportCsvBtn.addEventListener('click', () => {
    window.location.href = '/api/export.csv';
  });

  // Handle Copy CSV to Clipboard
  copyCsvBtn.addEventListener('click', async () => {
    try {
      copyCsvBtn.disabled = true;
      const originalText = copyCsvBtn.innerHTML;
      copyCsvBtn.innerHTML = '<i data-lucide="loader" class="btn-icon animate-spin"></i> Fetching...';
      lucide.createIcons();

      const response = await fetch('/api/export.csv');
      if (!response.ok) {
        throw new Error('No CSV data available to copy. Please run a search first.');
      }
      const csvText = await response.text();

      await navigator.clipboard.writeText(csvText);

      // Show copied confirmation
      copyCsvBtn.innerHTML = '<i data-lucide="check" class="btn-icon"></i> Copied!';
      copyCsvBtn.style.color = '#34d399'; // Success green text
      copyCsvBtn.style.borderColor = 'rgba(16, 185, 129, 0.4)';
      lucide.createIcons();

      setTimeout(() => {
        copyCsvBtn.innerHTML = originalText;
        copyCsvBtn.disabled = false;
        copyCsvBtn.style.color = '';
        copyCsvBtn.style.borderColor = '';
        lucide.createIcons();
      }, 2000);

    } catch (err) {
      console.error(err);
      alert(err.message || 'Failed to copy CSV data to clipboard.');
      copyCsvBtn.disabled = false;
      copyCsvBtn.innerHTML = '<i data-lucide="copy" class="btn-icon"></i> Copy CSV';
      lucide.createIcons();
    }
  });

  /**
   * Starts a visual progression helper to inform the user what the server is executing.
   */
  function startProgressSimulation(useOpenAI) {
    stopProgressSimulation();
    simulatedSeconds = 0;
    
    // Set first step active
    activateStep('geocode', 'Geocoding area coordinates...');

    progressInterval = setInterval(() => {
      simulatedSeconds += 0.5;

      if (simulatedSeconds === 1.5) {
        completeStep('geocode');
        activateStep('queries', 'Generating search queries...');
      } else if (simulatedSeconds === 3.0) {
        completeStep('queries');
        activateStep('search', 'Calling Google Places Text Search (New)...');
      } else if (simulatedSeconds === 7.0) {
        completeStep('search');
        activateStep('details', 'Calling Place Details for unique business IDs...');
      } else if (simulatedSeconds === 14.0) {
        completeStep('details');
        if (useOpenAI) {
          activateStep('enrich', 'Classifying companies with OpenAI...');
        } else {
          // If OpenAI is disabled, skip this step visually
          currentStatusText.textContent = 'Saving scraped results...';
        }
      }
    }, 500);
  }

  function stopProgressSimulation() {
    if (progressInterval) {
      clearInterval(progressInterval);
      progressInterval = null;
    }
  }

  function activateStep(key, statusText) {
    const el = steps[key];
    if (el) {
      el.classList.add('active');
      currentStatusText.textContent = statusText;
    }
  }

  function completeStep(key) {
    const el = steps[key];
    if (el) {
      el.classList.remove('active');
      el.classList.add('completed');
    }
  }

  function completeAllSteps(useOpenAI) {
    stopProgressSimulation();
    Object.keys(steps).forEach(key => {
      if (key === 'enrich' && !useOpenAI) return;
      completeStep(key);
    });
    currentStatusText.textContent = 'Pipeline execution successful!';
  }

  /**
   * Render results inside the data table
   */
  function displayResults(data) {
    leadsTableBody.innerHTML = '';
    
    resultsHeading.textContent = 'Scraped Company Leads';
    resultsSubheading.textContent = `Found ${data.total} manufacturing-related companies in "${data.area}"`;

    if (data.results.length === 0) {
      leadsTableBody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align: center; color: var(--text-muted); padding: 3rem;">
            No manufacturing companies found. Try expanding your search area or checking query parameters.
          </td>
        </tr>
      `;
    } else {
      data.results.forEach(company => {
        const row = document.createElement('tr');

        // Column 1: Name
        const nameCell = document.createElement('td');
        nameCell.className = 'company-name-cell';
        nameCell.textContent = company.name;
        row.appendChild(nameCell);

        // Column 2: Address
        const addressCell = document.createElement('td');
        addressCell.className = 'address-cell';
        addressCell.textContent = company.address || 'N/A';
        row.appendChild(addressCell);

        // Column 3: Phone
        const phoneCell = document.createElement('td');
        if (company.phone) {
          phoneCell.innerHTML = `
            <a href="tel:${company.phone}" class="phone-link">
              <i data-lucide="phone" style="width:0.85rem;height:0.85rem;"></i>
              ${company.phone}
            </a>
          `;
        } else {
          phoneCell.textContent = 'N/A';
          phoneCell.style.color = 'var(--text-dark)';
        }
        row.appendChild(phoneCell);

        // Column 4: Website
        const webCell = document.createElement('td');
        if (company.website) {
          const displayUrl = company.website.replace(/https?:\/\/(www\.)?/, '').split('/')[0];
          webCell.innerHTML = `
            <a href="${company.website}" target="_blank" rel="noopener noreferrer" class="web-link">
              <i data-lucide="external-link" style="width:0.85rem;height:0.85rem;"></i>
              ${displayUrl.length > 20 ? displayUrl.slice(0, 18) + '...' : displayUrl}
            </a>
          `;
        } else {
          webCell.textContent = 'N/A';
          webCell.style.color = 'var(--text-dark)';
        }
        row.appendChild(webCell);

        // Column 5: Maps Link
        const mapsCell = document.createElement('td');
        if (company.googleMapsUrl) {
          mapsCell.innerHTML = `
            <a href="${company.googleMapsUrl}" target="_blank" rel="noopener noreferrer" class="map-btn" title="View on Google Maps">
              <i data-lucide="map" style="width:1.1rem;height:1.1rem;"></i>
            </a>
          `;
        } else {
          mapsCell.textContent = '-';
        }
        row.appendChild(mapsCell);

        // Column 6: Type Badge
        const typeCell = document.createElement('td');
        const cleanType = (company.primaryType || 'establishment').replace(/_/g, ' ');
        typeCell.innerHTML = `<span class="badge badge-type">${cleanType}</span>`;
        row.appendChild(typeCell);

        // Column 7: AI Industry & Status
        const industryCell = document.createElement('td');
        if (company.isManufacturer !== null) {
          const isMfgBadge = company.isManufacturer
            ? '<span class="badge badge-manufacturer" style="margin-right:0.5rem;">Manufacturer</span>'
            : '<span class="badge badge-non-manufacturer" style="margin-right:0.5rem;">Irrelevant</span>';
          
          const indText = company.industry ? `<span class="badge badge-industry">${company.industry}</span>` : '';
          const reasonText = company.reason ? `<span class="reason-box">${company.reason}</span>` : '';
          
          industryCell.innerHTML = `
            <div style="display:flex; flex-direction:column; gap:0.25rem;">
              <div style="display:flex; align-items:center; flex-wrap:wrap; gap:0.25rem;">
                ${isMfgBadge} ${indText}
              </div>
              ${reasonText}
            </div>
          `;
        } else {
          industryCell.textContent = 'Not Evaluated';
          industryCell.style.color = 'var(--text-dark)';
        }
        row.appendChild(industryCell);

        // Column 8: AI Confidence
        const confidenceCell = document.createElement('td');
        if (company.confidence !== null) {
          const pct = Math.round(company.confidence * 100);
          let colorClass = 'confidence-high';
          let icon = 'shield-check';

          if (company.confidence < 0.5) {
            colorClass = 'confidence-low';
            icon = 'shield-alert';
          } else if (company.confidence < 0.8) {
            colorClass = 'confidence-medium';
            icon = 'shield';
          }

          confidenceCell.innerHTML = `
            <span class="confidence-badge ${colorClass}">
              <i data-lucide="${icon}" style="width:1rem;height:1rem;"></i>
              ${pct}%
            </span>
          `;
        } else {
          confidenceCell.textContent = '-';
          confidenceCell.style.color = 'var(--text-dark)';
        }
        row.appendChild(confidenceCell);

        row.className = 'company-row';
        leadsTableBody.appendChild(row);
      });
    }

    // Refresh icons inside table dynamically
    lucide.createIcons();
    resultsSection.classList.remove('hidden');
  }
});
