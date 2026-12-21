const YEAR = 2027;
const DB = window.HOLIDAY_DB_2027;

if (!DB || DB.metadata?.year !== YEAR) {
  throw new Error("2027 holiday database is missing or invalid.");
}

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const MONTHS = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#039;",
})[character]);
const dateObj = (date) => new Date(`${date}T00:00:00`);
const dateLabel = (date) => {
  const value = dateObj(date);
  return `${value.getMonth() + 1}月${value.getDate()}日`;
};
const weekdayLabel = (date) => `周${WEEKDAYS[(dateObj(date).getDay() + 6) % 7]}`;
const isoDate = (year, month, day) => `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
const countries = DB.countries;
const countryById = new Map(countries.map((country) => [country.id, country]));
const GEO_LABELS = [
  "马德里+穆尔西亚", "中国香港", "中国台湾", "吉隆坡", "森美兰", "柔佛", "沙巴", "登嘉楼", "玻璃市", "吉打", "槟城", "彭亨", "马六甲", "吉兰丹", "砂拉越", "霹雳", "雪兰莪", "慕尼黑", "里斯本", "马德里", "穆尔西亚", "巴塞罗那",
];
const sourceRecords = countries.flatMap((country) => country.holidays.map((holiday) => ({
  ...holiday,
  country_id: country.id,
  country_zh: country.zh,
  country_en: country.en,
  region: country.region,
}))).filter((record) => {
  const text = `${record.name || ""} ${record.kind || ""} ${record.remark || ""} ${record.scope_detail || ""}`;
  return record.off !== false && !record.workday && !record.adjustment
    && !/working day|workday|make-up work|调休上班|补班|substitut|replacement|observed|in lieu|补假|补休|调休|振替|共同休假/i.test(text);
});

function cleanText(value) {
  return String(value ?? "").replace(/法定公共假期|非法定公共假期|法定假期|法定/g, "").replace(/\s*·\s*/g, " · ").trim();
}

function geoLabelFor(record) {
  const country = countryById.get(record.country_id);
  const raw = String(record.country_zh_raw || "").trim();
  const base = String(country?.zh || "").trim();
  if (raw && raw !== base) {
    const suffix = raw.replace(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[-－—]?\\s*`), "").trim();
    if (suffix && suffix !== "全国") return suffix;
  }
  const contextualText = `${record.scope_detail || ""} ${record.remark || ""}`;
  return GEO_LABELS.find((label) => contextualText.includes(label)) || "";
}

const baseRecords = sourceRecords.map((record) => ({
  ...record,
  geo: geoLabelFor(record),
}));
const profiles = countries.flatMap((country) => {
  const countryRecords = baseRecords.filter((record) => record.country_id === country.id);
  const regionalLabels = [...new Set(countryRecords.map((record) => record.geo).filter(Boolean))];
  const nationalLabel = regionalLabels.length ? `${country.zh} · 全国` : country.zh;
  const definitions = [
    { key: `${country.id}::全国`, geo: "", label: nationalLabel, type: "national" },
    ...regionalLabels.map((geo) => ({ key: `${country.id}::${geo}`, geo, label: `${country.zh} · ${geo}`, type: "regional" })),
  ];
  return definitions.map((definition) => ({
    key: definition.key,
    countryId: country.id,
    countryZh: country.zh,
    countryEn: country.en,
    region: country.region,
    geo: definition.geo,
    label: definition.label,
    records: countryRecords
      .filter((record) => definition.type === "national" ? !record.geo : !record.geo || record.geo === definition.geo)
      .map((record) => ({ ...record, profileKey: definition.key, profileLabel: definition.label })),
  }));
});
const allRecords = baseRecords.map((record) => ({
  ...record,
  profileKey: `${record.country_id}::全国`,
  profileLabel: record.country_zh,
}));
const profileByKey = new Map(profiles.map((profile) => [profile.key, profile]));
const globeLocations = Object.fromEntries(countries.filter((country) => country.location).map((country) => [country.id, country.location]));

let selectedId = countryById.has("cn-hk") ? "cn-hk" : countries[0]?.id;
let selectedProfileKey = `${selectedId}::全国`;
let selectedCountryDate = null;
let selectedRegion = "全球";
let selectedGlobalDate = firstHolidayDate("全球") || `${YEAR}-01-01`;
let selectedGlobalMonth = dateObj(selectedGlobalDate).getMonth();
let detailFilters = { profile: "", month: "", scope: "", query: "" };

function holidayMap(records) {
  const map = new Map();
  records.forEach((item) => {
    if (!map.has(item.date)) map.set(item.date, []);
    map.get(item.date).push(item);
  });
  return map;
}

function regionRecords(region = selectedRegion) {
  return allRecords.filter((record) => region === "全球" || record.region === region);
}

function firstHolidayDate(region = selectedRegion) {
  return regionRecords(region).map((record) => record.date).sort()[0] || null;
}

function profileSearchText(profile) {
  const country = countryById.get(profile.countryId);
  return `${profile.label} ${profile.countryEn} ${profile.region} ${profile.geo} ${profile.countryId} ${(country?.search_terms || []).join(" ")}`.toLowerCase();
}

function profilesForRegion(region = selectedRegion) {
  return profiles.filter((profile) => region === "全球" || profile.region === region);
}

function profileRecords(profileKey = selectedProfileKey) {
  return profileByKey.get(profileKey)?.records || [];
}

function displayDetails(item) {
  return [
    cleanText(item.kind),
    item.geo ? `区域：${cleanText(item.geo)}` : "",
    cleanText(item.scope),
    cleanText(item.scope_detail),
    cleanText(item.remark),
  ].filter(Boolean).join(" · ");
}

function recordScopeLabels(item) {
  return [
    item.geo ? `区域：${cleanText(item.geo)}` : "",
    item.scope && item.scope !== "全部员工适用" ? cleanText(item.scope) : "",
    item.scope_detail ? cleanText(item.scope_detail) : "",
  ].filter(Boolean);
}

function scopeMarker(items) {
  const markers = [...new Set(items.flatMap(recordScopeLabels))];
  if (!markers.length) return "";
  const regions = [...new Set(items.map((item) => item.geo).filter(Boolean))];
  const label = regions.length ? regions.join(" / ") : "范围";
  return `<span class="scope-mark" title="${esc(markers.join("；"))}">${esc(label)}</span>`;
}

function updateStaticCounts() {
  document.querySelectorAll("[data-country-count]").forEach((element) => {
    element.textContent = DB.metadata.country_count;
  });
  document.querySelectorAll("[data-record-count]").forEach((element) => {
    element.textContent = DB.metadata.record_count;
  });
  document.querySelectorAll("[data-year]").forEach((element) => {
    element.textContent = YEAR;
  });
  const refreshStatus = window.HOLIDAY_REFRESH_STATUS || {};
  const refreshed = String(refreshStatus.refreshed_at || DB.metadata.refreshed_at || DB.metadata.generated_at || DB.metadata.updated_date || "");
  const match = refreshed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  const dateOnly = refreshed.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const label = match
    ? `数据刷新：${match[1]}年${match[2]}月${match[3]}日 ${match[4]}:${match[5]}`
    : dateOnly
      ? `数据刷新：${dateOnly[1]}年${dateOnly[2]}月${dateOnly[3]}日`
      : "数据刷新：—";
  document.querySelectorAll("[data-updated-at]").forEach((element) => {
    element.textContent = label;
  });
}

function renderSuggestions(query) {
  const suggestions = $("#suggestions");
  if (!suggestions) return;
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    suggestions.classList.remove("open");
    return;
  }
  const matches = profilesForRegion(selectedRegion).filter((profile) => profileSearchText(profile).includes(normalized)).slice(0, 8);
  suggestions.innerHTML = matches.length
    ? matches.map((profile) => `<button class="suggestion" type="button" data-profile="${esc(profile.key)}"><span><strong>${esc(profile.label)}</strong><small> · ${esc(profile.countryEn)}</small></span><small>${esc(profile.region)}</small></button>`).join("")
    : '<div class="empty">当前地区没有匹配的国家 / 地区。</div>';
  suggestions.classList.add("open");
  suggestions.querySelectorAll(".suggestion").forEach((button) => {
    button.addEventListener("click", () => selectProfile(button.dataset.profile, { scroll: true }));
  });
}

function renderProfileCalendar(profile) {
  const records = profile.records;
  const map = holidayMap(records);
  $("#calendarCountry").textContent = `${profile.label} · ${YEAR}`;
  $("#calendarProfileHint").textContent = "区域差异和员工范围显示在日期标记上";
  $("#calendarGrid").innerHTML = MONTHS.map((monthName, month) => {
    const firstDay = new Date(YEAR, month, 1);
    const daysInMonth = new Date(YEAR, month + 1, 0).getDate();
    const offset = (firstDay.getDay() + 6) % 7;
    const blanks = Array.from({ length: offset }, () => '<span class="blank-day"></span>').join("");
    const days = Array.from({ length: daysInMonth }, (_, index) => {
      const date = isoDate(YEAR, month, index + 1);
      const items = map.get(date) || [];
       const classes = ["day", items.length ? "is-holiday" : "", items.some((item) => item.approx || item.optional) ? "is-approx" : "", selectedCountryDate === date ? "is-selected" : ""].filter(Boolean).join(" ");
       const title = items.length ? `${date} · ${items.map((item) => `${item.name}${recordScopeLabels(item).length ? `（${recordScopeLabels(item).join("；")}）` : ""}`).join(" / ")}` : `${date} · ${monthName}${index + 1}日`;
       return `<button class="${classes}" data-date="${date}" title="${esc(title)}" aria-label="${esc(title)}">${index + 1}${items.length ? '<i class="dot"></i>' : ""}${scopeMarker(items)}</button>`;
    }).join("");
    return `<article class="month"><div class="month-head"><strong>${monthName}</strong><span>${YEAR}</span></div><div class="weekdays">${WEEKDAYS.map((day) => `<span class="weekday">${day}</span>`).join("")}</div><div class="month-days">${blanks}${days}</div></article>`;
  }).join("");
  $("#calendarGrid").querySelectorAll(".day").forEach((button) => {
    button.addEventListener("click", () => {
      selectedCountryDate = button.dataset.date;
      const items = map.get(selectedCountryDate) || [];
       const details = items.map((item) => `${item.name}${recordScopeLabels(item).length ? `（${recordScopeLabels(item).join("；")}）` : ""}`).join("；");
       $("#calendarDetail").innerHTML = items.length
         ? `<strong>${dateLabel(selectedCountryDate)} · ${weekdayLabel(selectedCountryDate)}</strong>　${esc(details)}`
        : `${dateLabel(selectedCountryDate)} · ${weekdayLabel(selectedCountryDate)}　这一天没有记录。`;
       renderProfileCalendar(profile);
    });
  });
}

function selectCountry(id, { scroll = false, syncRegion = true } = {}) {
  if (!countryById.has(id)) return;
  const country = countryById.get(id);
  if (syncRegion && selectedRegion !== country.region) {
    selectedRegion = country.region;
    renderRegionFilter();
  }
  const fallback = profileByKey.get(`${id}::全国`);
  if (fallback) selectProfile(fallback.key, { scroll });
}

function selectProfile(profileKey, { scroll = false } = {}) {
  const profile = profileByKey.get(profileKey);
  if (!profile) return;
  selectedProfileKey = profile.key;
  selectedId = profile.countryId;
  selectedCountryDate = null;
  $("#calendarCountrySearch").value = profile.label;
  $("#calendarSuggestions").classList.remove("open");
  renderProfileCalendar(profile);
  detailFilters.profile = profile.key;
  renderDetailFilters();
  renderDetailTable();
  document.querySelectorAll(".map-dot").forEach((dot) => dot.classList.toggle("active", dot.dataset.country === profile.countryId));
  if (typeof drawGlobe === "function") drawGlobe();
  if (scroll) $("#calendar").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderMapDots() {
  $("#mapDots").innerHTML = countries.filter((country) => globeLocations[country.id]).map((country) => `<button class="map-dot" data-country="${country.id}" aria-label="${esc(country.zh)}"></button>`).join("");
  $("#mapDots").querySelectorAll(".map-dot").forEach((dot) => {
    dot.addEventListener("click", () => selectCountry(dot.dataset.country, { scroll: true }));
  });
}

function regionCountryList(region) {
  return countries.filter((country) => region === "全球" || country.region === region);
}

function renderCalendarSuggestions(query = "", open = true) {
  const normalized = query.trim().toLowerCase();
  const available = profilesForRegion(selectedRegion);
  const matches = normalized ? available.filter((profile) => profileSearchText(profile).includes(normalized)) : available;
  $("#calendarSuggestions").innerHTML = matches.length
    ? matches.map((profile) => `<button class="suggestion" type="button" data-profile="${esc(profile.key)}"><span><strong>${esc(profile.label)}</strong><small> · ${esc(profile.countryEn)}</small></span><small>${esc(profile.geo ? `区域选项 · ${profile.geo}` : "全国选项")}</small></button>`).join("")
    : '<div class="empty">当前地区没有匹配的国家 / 地区。</div>';
  $("#calendarSuggestions").classList.toggle("open", open);
  $("#calendarSuggestions").querySelectorAll("[data-profile]").forEach((button) => {
    button.addEventListener("click", () => selectProfile(button.dataset.profile, { scroll: false }));
  });
}

function preparePage() {
  const main = $("#top");
  const rules = $("#rules");
  const explore = $("#explore");
  const calendar = $("#calendar");
  if (main && rules && explore && rules.parentElement === main) {
    main.insertBefore(rules, explore);
  }
  const globe = explore?.querySelector(".globe-wrap");
  const calendarShell = calendar?.querySelector(".calendar-shell");
  if (calendar && globe && calendarShell && !calendar.querySelector(".calendar-map-layout")) {
    const layout = document.createElement("div");
    layout.className = "calendar-map-layout";
    calendarShell.replaceWith(layout);
    layout.append(calendarShell, globe);
  }
  $("#calendarTitle").textContent = "国家年度日历";
  calendar?.querySelector(".calendar-toolbar p")?.remove();
  const legend = calendar?.querySelector(".calendar-legend");
  if (legend) legend.innerHTML = '<span><i></i>需要放假</span><span><i class="approx"></i>部分员工适用 / 待确认</span>';
  $("#globalFirstHoliday")?.remove();
  const ruleCards = document.querySelectorAll("#rules .rule-card");
  if (ruleCards[0]) ruleCards[0].querySelector("p").innerHTML = ruleCards[0].querySelector("p").innerHTML.replace("IHR 及业务团队", "HR 及业务团队");
  if (ruleCards[2]) ruleCards[2].querySelector("p").innerHTML = "<span>发起人：国家HRBP/国家HROPS</span><span>审批人：区总 → 国际部HR Head → 国际部政委</span>";
}

function setupRegionFilter() {
  const select = $("#regionFilter");
  if (!select) return;
  const control = document.createElement("div");
  control.className = "region-filter-control";
  control.innerHTML = '<div class="region-filter-trigger"><input id="regionFilterSearch" type="search" autocomplete="off" placeholder="搜索地区" aria-label="搜索所属地区"><button id="regionFilterToggle" type="button" aria-label="展开地区选项">⌄</button></div><div class="region-filter-current">当前地区：<strong id="regionFilterValue"></strong></div><div class="region-filter-menu" id="regionFilterMenu" role="listbox"></div>';
  select.replaceWith(control);
}

function renderRegionOptions(query = "", open = true) {
  const menu = $("#regionFilterMenu");
  if (!menu) return;
  const regions = ["全球", ...DB.metadata.regions];
  const normalized = query.trim().toLowerCase();
  const matches = normalized ? regions.filter((region) => region.toLowerCase().includes(normalized)) : regions;
  menu.innerHTML = matches.length
    ? matches.map((region) => `<button type="button" class="region-option${region === selectedRegion ? " is-selected" : ""}" data-region="${esc(region)}" role="option" aria-selected="${region === selectedRegion}">${esc(region === "全球" ? "全球（全部国家/地区）" : region)}</button>`).join("")
    : '<div class="empty">没有匹配的地区。</div>';
  menu.classList.toggle("open", open);
  menu.querySelectorAll("[data-region]").forEach((button) => {
    button.addEventListener("click", () => {
      applyRegion(button.dataset.region);
      menu.classList.remove("open");
    });
  });
}

function renderRegionFilter() {
  const displayRegion = selectedRegion === "全球" ? "全球（全部国家/地区）" : selectedRegion;
  $("#regionFilterValue").textContent = displayRegion;
  $("#regionFilterSearch").value = displayRegion;
  const selected = regionCountryList(selectedRegion);
  $("#regionSummary").textContent = `包含 ${selected.length} 个国家/地区：${selected.map((country) => country.zh).join("、")}`;
  renderRegionOptions("", false);
  renderCalendarSuggestions("", false);
}

function globalDateMap(records = regionRecords()) {
  const map = new Map();
  records.filter((record) => record.off).forEach((record) => {
    if (!map.has(record.date)) map.set(record.date, []);
    map.get(record.date).push(record);
  });
  return map;
}

function intensityClass(count) {
  const limits = selectedRegion === "全球" ? [5, 10, 15, 20] : [3, 6, 9, 12];
  if (!count) return 0;
  if (count <= limits[0]) return 1;
  if (count <= limits[1]) return 2;
  if (count <= limits[2]) return 3;
  if (count <= limits[3]) return 4;
  return 5;
}

function renderGlobalCalendar() {
  const map = globalDateMap();
  const month = selectedGlobalMonth;
  const firstDay = new Date(YEAR, month, 1);
  const daysInMonth = new Date(YEAR, month + 1, 0).getDate();
  const offset = (firstDay.getDay() + 6) % 7;
  $("#globalMonthLabel").textContent = `${MONTHS[month]} ${YEAR}`;
  $("#globalCalendarDays").innerHTML = `${Array.from({ length: offset }, () => '<span class="global-day blank"></span>').join("")}${Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1;
    const date = isoDate(YEAR, month, day);
    const items = map.get(date) || [];
    const uniqueCountries = [...new Map(items.map((item) => [item.country_id, item])).values()];
    const names = uniqueCountries.slice(0, 2).map((item) => item.country_zh);
    const overflow = Math.max(0, uniqueCountries.length - 2);
    const partial = items.some((item) => item.optional);
    const weekend = [0, 6].includes(dateObj(date).getDay());
    const classes = ["global-day", `heat-${intensityClass(uniqueCountries.length)}`, weekend && !items.length ? "is-weekend" : "", selectedGlobalDate === date ? "is-selected" : ""].filter(Boolean).join(" ");
    return `<button class="${classes}" data-date="${date}" aria-label="${esc(`${dateLabel(date)}，${uniqueCountries.length} 个国家/地区休假`)}"><span class="global-day-number">${day}</span>${uniqueCountries.length ? `<span class="global-day-count">${uniqueCountries.length}</span>` : ""}${partial ? '<i class="partial-dot" aria-label="部分员工适用"></i>' : ""}<span class="global-day-names">${names.map(esc).join("<br>")}${overflow ? `<br>+${overflow}` : ""}</span></button>`;
  }).join("")}`;
  $("#globalCalendarDays").querySelectorAll("button[data-date]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedGlobalDate = button.dataset.date;
      renderGlobalCalendar();
      renderGlobalDayDetails();
    });
  });
}

function renderGlobalDayDetails() {
  const items = (globalDateMap().get(selectedGlobalDate) || []).slice().sort((a, b) => a.country_zh.localeCompare(b.country_zh, "zh-CN"));
  const countryCount = new Set(items.map((item) => item.country_id)).size;
  $("#globalDetailDate").textContent = `${YEAR}年${dateLabel(selectedGlobalDate)}`;
  $("#globalDetailStats").textContent = `${weekdayLabel(selectedGlobalDate)} · ${countryCount} 个国家/地区休假 · ${items.length} 条假期记录`;
  $("#globalDayList").innerHTML = items.length ? items.map((item) => `<article class="global-detail-row"><div class="global-detail-country"><strong>${esc(item.country_zh)}</strong><span>${esc(item.region)}</span></div><div><h4>${esc(item.name)}</h4><p>${esc(displayDetails(item))}</p></div><div class="global-detail-tags"><span>${esc(item.scope || "")}</span></div></article>`).join("") : `<div class="global-empty">${selectedRegion === "全球" ? "全球" : selectedRegion}范围内当日无公共假期</div>`;
}

function renderDetailFilters() {
  const availableProfiles = profilesForRegion(selectedRegion);
  $("#detailCountryFilter").innerHTML = `<option value="">全部国家/地区</option>${availableProfiles.map((profile) => `<option value="${esc(profile.key)}">${esc(profile.label)}</option>`).join("")}`;
  if (!availableProfiles.some((profile) => profile.key === detailFilters.profile)) detailFilters.profile = "";
  $("#detailCountryFilter").value = detailFilters.profile;
}

function filteredDetailRecords() {
  const query = detailFilters.query.trim().toLowerCase();
  const records = detailFilters.profile ? profileRecords(detailFilters.profile) : regionRecords();
  return records.filter((record) => {
    if (detailFilters.profile && record.profileKey !== detailFilters.profile) return false;
    if (detailFilters.month && dateObj(record.date).getMonth() + 1 !== Number(detailFilters.month)) return false;
    if (detailFilters.scope && record.scope !== detailFilters.scope) return false;
    if (query && !`${record.name} ${record.country_zh} ${record.country_en} ${record.profileLabel} ${record.scope_detail || ""}`.toLowerCase().includes(query)) return false;
    return true;
  }).sort((a, b) => a.date.localeCompare(b.date) || a.country_zh.localeCompare(b.country_zh, "zh-CN"));
}

function renderDetailTable() {
  const records = filteredDetailRecords();
  const shown = records.slice(0, 200);
  $("#detailCount").textContent = `共 ${records.length} 条`;
  $("#detailTableBody").innerHTML = shown.map((item) => {
    const scopeDetails = [item.geo ? `区域：${cleanText(item.geo)}` : "", cleanText(item.scope_detail), cleanText(item.remark)].filter(Boolean).join("；");
    return `<tr><td>${esc(item.profileLabel)}</td><td>${esc(item.region)}</td><td>${esc(item.name)}</td><td>${esc(item.date)}</td><td>${esc(cleanText(item.scope) || "-")}</td><td>${esc(scopeDetails || "-")}</td><td>${esc(cleanText(item.remark) || "-")}</td></tr>`;
  }).join("");
  $("#detailOverflow").textContent = records.length > 200 ? `还有 ${records.length - 200} 条，请缩小筛选范围` : "";
}

function applyRegion(region) {
  selectedRegion = region;
  detailFilters.profile = "";
  selectedGlobalDate = firstHolidayDate(region) || `${YEAR}-01-01`;
  selectedGlobalMonth = dateObj(selectedGlobalDate).getMonth();
  renderRegionFilter();
  renderGlobalCalendar();
  renderGlobalDayDetails();
  renderDetailFilters();
  renderDetailTable();
  const availableProfiles = profilesForRegion(selectedRegion);
  const nextProfile = availableProfiles.find((profile) => profile.countryId === selectedId) || availableProfiles[0];
  if (nextProfile) selectProfile(nextProfile.key);
}

function bindControls() {
  $("#calendarCountrySearch").addEventListener("input", (event) => renderCalendarSuggestions(event.target.value));
  $("#calendarCountrySearch").addEventListener("focus", () => renderCalendarSuggestions("", true));
  $("#calendarCountrySearch").addEventListener("click", () => renderCalendarSuggestions("", true));
  $("#calendarSearchForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const query = $("#calendarCountrySearch").value.trim().toLowerCase();
    const match = profilesForRegion(selectedRegion).find((profile) => profileSearchText(profile).includes(query));
    if (match) selectProfile(match.key, { scroll: false });
    else renderCalendarSuggestions(query);
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search-box, .region-filter-control")) {
      $("#suggestions")?.classList.remove("open");
      $("#calendarSuggestions")?.classList.remove("open");
      $("#regionFilterMenu")?.classList.remove("open");
    }
  });
  $("#regionFilterSearch").addEventListener("focus", () => renderRegionOptions("", true));
  $("#regionFilterSearch").addEventListener("click", () => renderRegionOptions("", true));
  $("#regionFilterSearch").addEventListener("input", (event) => renderRegionOptions(event.target.value, true));
  $("#regionFilterSearch").addEventListener("keydown", (event) => {
    if (event.key === "Escape") $("#regionFilterMenu").classList.remove("open");
  });
  $("#regionFilterToggle").addEventListener("click", () => {
    const menu = $("#regionFilterMenu");
    renderRegionOptions($("#regionFilterSearch").value, !menu.classList.contains("open"));
  });
  $("#globalPrevMonth").addEventListener("click", () => {
    selectedGlobalMonth = (selectedGlobalMonth + 11) % 12;
    renderGlobalCalendar();
  });
  $("#globalNextMonth").addEventListener("click", () => {
    selectedGlobalMonth = (selectedGlobalMonth + 1) % 12;
    renderGlobalCalendar();
  });
  $("#detailCountryFilter").addEventListener("change", (event) => { detailFilters.profile = event.target.value; renderDetailTable(); if (event.target.value) selectProfile(event.target.value); });
  $("#detailMonthFilter").addEventListener("change", (event) => { detailFilters.month = event.target.value; renderDetailTable(); });
  $("#detailScopeFilter").addEventListener("change", (event) => { detailFilters.scope = event.target.value; renderDetailTable(); });
  $("#detailSearch").addEventListener("input", (event) => { detailFilters.query = event.target.value; renderDetailTable(); });
}

preparePage();
setupRegionFilter();
updateStaticCounts();
renderMapDots();
initGlobe();
selectCountry(selectedId, { syncRegion: false });
renderRegionFilter();
renderGlobalCalendar();
renderGlobalDayDetails();
renderDetailFilters();
renderDetailTable();
bindControls();
