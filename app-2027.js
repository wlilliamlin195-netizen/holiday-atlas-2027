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
const allRecords = countries.flatMap((country) => country.holidays.map((holiday) => ({
  ...holiday,
  country_id: country.id,
  country_zh: country.zh,
  country_en: country.en,
  region: country.region,
})));
const globeLocations = Object.fromEntries(countries.filter((country) => country.location).map((country) => [country.id, country.location]));

let selectedId = countryById.has("cn-hk") ? "cn-hk" : countries[0]?.id;
let selectedCountryDate = null;
let selectedRegion = "全球";
let selectedGlobalDate = firstHolidayDate("全球") || `${YEAR}-01-01`;
let selectedGlobalMonth = dateObj(selectedGlobalDate).getMonth();
let detailFilters = { country: "", month: "", scope: "", query: "" };

function isWorkday(item) {
  return Boolean(item.workday) || item.off === false;
}

function isAdjustment(item) {
  return !isWorkday(item) && (Boolean(item.adjustment) || /替代休息日|替代公休日|调休休息日|补假|补休|共同休假|振替休日|substitut|replacement|observed|in lieu/i.test(`${item.name} ${item.kind}`));
}

function holidayMap(country) {
  const map = new Map();
  country.holidays.forEach((item) => {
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

function countrySearchText(country) {
  return `${country.zh} ${country.en} ${country.region} ${country.id} ${(country.search_terms || []).join(" ")}`.toLowerCase();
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
}

function renderQuick() {
  const preferred = ["cn-hk", "tw", "jp", "kr", "au", "sg", "de", "fr"];
  const ids = preferred.filter((id) => countryById.has(id)).slice(0, 6);
  $("#quickSearches").innerHTML = ids.map((id) => `<button type="button" data-id="${id}">${esc(countryById.get(id).zh)}</button>`).join("");
  $("#quickSearches").querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => selectCountry(button.dataset.id, { scroll: true }));
  });
}

function renderSuggestions(query) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    $("#suggestions").classList.remove("open");
    return;
  }
  const matches = countries.filter((country) => countrySearchText(country).includes(normalized)).slice(0, 8);
  $("#suggestions").innerHTML = matches.length
    ? matches.map((country) => `<button class="suggestion" type="button" data-id="${country.id}"><span><strong>${esc(country.zh)}</strong><small> · ${esc(country.en)}</small></span><small>${esc(country.region)}</small></button>`).join("")
    : '<div class="empty">没有匹配的国家，请尝试中文名或英文名。</div>';
  $("#suggestions").classList.add("open");
  $("#suggestions").querySelectorAll(".suggestion").forEach((button) => {
    button.addEventListener("click", () => selectCountry(button.dataset.id, { scroll: true }));
  });
}

function holidayBadge(item) {
  if (isWorkday(item)) return '<span class="badge badge-workday">调休上班</span>';
  if (item.optional) return '<span class="badge badge-approx">部分员工适用</span>';
  return `<span class="badge badge-off">${item.off ? "需要放假" : "普通日期"}</span>`;
}

function legalLabel(item) {
  if (item.legal === true) return "法定";
  if (item.legal === false) return "非法定";
  return "未标注";
}

function renderCountry(country) {
  const confirmedByDate = new Map();
  country.holidays.filter((item) => item.off && !item.optional).forEach((item) => {
    confirmedByDate.set(item.date, Math.max(confirmedByDate.get(item.date) || 0, item.duration === "half" ? 0.5 : 1));
  });
  const offCount = [...confirmedByDate.values()].reduce((sum, value) => sum + value, 0);
  const weekendCount = new Set(country.holidays.filter((item) => [0, 6].includes(dateObj(item.date).getDay())).map((item) => item.date)).size;
  const adjustmentCount = country.holidays.filter((item) => isAdjustment(item) || isWorkday(item)).length;
  $("#selectedCountryName").textContent = country.zh;
  $("#selectedCountryEn").textContent = `${country.en} · ${YEAR}`;
  $("#selectedRegion").textContent = country.region;
  $("#holidayCount").textContent = country.holidays.length;
  $("#dayOffCount").textContent = offCount;
  $("#weekendCount").textContent = weekendCount;
  $("#adjustmentCount").textContent = adjustmentCount;
  $("#heroHolidayCount").textContent = offCount;
  $("#countryNote").textContent = country.note;
  $("#adjustmentNote").textContent = "法定性、适用范围和备注均按 2027 数据底表原值展示。";
  $("#calendarCountry").textContent = `${country.zh} · ${YEAR}`;
  $("#holidayList").innerHTML = country.holidays.slice().sort((a, b) => a.date.localeCompare(b.date)).map((item) => {
    const details = [item.kind, item.scope, item.scope_detail, item.remark].filter(Boolean).join(" · ");
    return `<div class="holiday-row"><div class="holiday-date"><strong>${dateObj(item.date).getDate()}</strong><span>${dateObj(item.date).getMonth() + 1}月 · ${weekdayLabel(item.date)}</span></div><div><div class="holiday-title">${esc(item.name)}</div><div class="holiday-sub">${esc(details)}</div></div><div class="holiday-badges">${holidayBadge(item)}${isAdjustment(item) ? '<span class="badge badge-adjustment">调休 / 补假</span>' : ""}${item.approx ? '<span class="badge badge-approx">待确认</span>' : ""}</div></div>`;
  }).join("");
  const now = new Date();
  const todayKey = now.getFullYear() === YEAR ? isoDate(YEAR, now.getMonth(), now.getDate()) : `${YEAR}-01-01`;
  const offItems = country.holidays.filter((item) => item.off).sort((a, b) => a.date.localeCompare(b.date));
  const next = offItems.find((item) => item.date >= todayKey) || offItems[0];
  $("#nextHoliday").innerHTML = next
    ? `<span class="next-icon">✦</span><div><strong>${esc(next.name)}</strong><span>${dateLabel(next.date)} · ${weekdayLabel(next.date)}</span></div>`
    : '<span class="next-icon">✦</span><div><strong>暂无记录</strong><span>当前数据表没有记录</span></div>';
}

function renderCountryCalendar(country) {
  const map = holidayMap(country);
  $("#calendarGrid").innerHTML = MONTHS.map((monthName, month) => {
    const firstDay = new Date(YEAR, month, 1);
    const daysInMonth = new Date(YEAR, month + 1, 0).getDate();
    const offset = (firstDay.getDay() + 6) % 7;
    const blanks = Array.from({ length: offset }, () => '<span class="blank-day"></span>').join("");
    const days = Array.from({ length: daysInMonth }, (_, index) => {
      const date = isoDate(YEAR, month, index + 1);
      const items = map.get(date) || [];
      const classes = ["day", items.length ? "is-holiday" : "", items.some((item) => item.approx || item.optional) ? "is-approx" : "", items.some(isAdjustment) ? "is-adjustment" : "", items.some(isWorkday) ? "is-workday" : "", selectedCountryDate === date ? "is-selected" : ""].filter(Boolean).join(" ");
      const title = items.length ? items.map((item) => item.name).join(" / ") : `${monthName}${index + 1}日`;
      return `<button class="${classes}" data-date="${date}" title="${esc(title)}" aria-label="${esc(title)}">${index + 1}${items.length ? '<i class="dot"></i>' : ""}</button>`;
    }).join("");
    return `<article class="month"><div class="month-head"><strong>${monthName}</strong><span>${YEAR}</span></div><div class="weekdays">${WEEKDAYS.map((day) => `<span class="weekday">${day}</span>`).join("")}</div><div class="month-days">${blanks}${days}</div></article>`;
  }).join("");
  $("#calendarGrid").querySelectorAll(".day").forEach((button) => {
    button.addEventListener("click", () => {
      selectedCountryDate = button.dataset.date;
      const items = map.get(selectedCountryDate) || [];
      $("#calendarDetail").innerHTML = items.length
        ? `<strong>${dateLabel(selectedCountryDate)} · ${weekdayLabel(selectedCountryDate)}</strong>　${items.map((item) => esc(item.name)).join("；")}`
        : `${dateLabel(selectedCountryDate)} · ${weekdayLabel(selectedCountryDate)}　这一天没有记录。`;
      renderCountryCalendar(country);
    });
  });
}

function selectCountry(id, { scroll = false } = {}) {
  if (!countryById.has(id)) return;
  selectedId = id;
  selectedCountryDate = null;
  const country = countryById.get(id);
  $("#countrySearch").value = country.zh;
  $("#suggestions").classList.remove("open");
  renderCountry(country);
  renderCountryCalendar(country);
  document.querySelectorAll(".map-dot").forEach((dot) => dot.classList.toggle("active", dot.dataset.country === id));
  if (typeof drawGlobe === "function") drawGlobe();
  if (scroll) $("#countryTitle").scrollIntoView({ behavior: "smooth", block: "start" });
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

function renderRegionFilter() {
  const regions = ["全球", ...DB.metadata.regions];
  $("#regionFilter").innerHTML = regions.map((region) => `<option value="${esc(region)}">${esc(region === "全球" ? "全球（全部国家/地区）" : region)}</option>`).join("");
  $("#regionFilter").value = selectedRegion;
  const selected = regionCountryList(selectedRegion);
  $("#regionSummary").textContent = `包含 ${selected.length} 个国家/地区：${selected.map((country) => country.zh).join("、")}`;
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
  $("#globalDayList").innerHTML = items.length ? items.map((item) => `<article class="global-detail-row"><div class="global-detail-country"><strong>${esc(item.country_zh)}</strong><span>${esc(item.region)}</span></div><div><h4>${esc(item.name)}</h4><p>${esc([item.kind, item.scope, item.scope_detail, item.remark].filter(Boolean).join(" · "))}</p></div><div class="global-detail-tags"><span>${legalLabel(item)}</span><span>${esc(item.scope)}</span></div></article>`).join("") : `<div class="global-empty">${selectedRegion === "全球" ? "全球" : selectedRegion}范围内当日无公共假期</div>`;
}

function renderDetailFilters() {
  const availableCountries = regionCountryList(selectedRegion);
  $("#detailCountryFilter").innerHTML = `<option value="">全部国家/地区</option>${availableCountries.map((country) => `<option value="${country.id}">${esc(country.zh)}</option>`).join("")}`;
  $("#detailCountryFilter").value = detailFilters.country;
}

function filteredDetailRecords() {
  const query = detailFilters.query.trim().toLowerCase();
  return regionRecords().filter((record) => {
    if (detailFilters.country && record.country_id !== detailFilters.country) return false;
    if (detailFilters.month && dateObj(record.date).getMonth() + 1 !== Number(detailFilters.month)) return false;
    if (detailFilters.scope && record.scope !== detailFilters.scope) return false;
    if (query && !`${record.name} ${record.country_zh} ${record.country_en}`.toLowerCase().includes(query)) return false;
    return true;
  }).sort((a, b) => a.date.localeCompare(b.date) || a.country_zh.localeCompare(b.country_zh, "zh-CN"));
}

function renderDetailTable() {
  const records = filteredDetailRecords();
  const shown = records.slice(0, 200);
  $("#detailCount").textContent = `共 ${records.length} 条`;
  $("#detailTableBody").innerHTML = shown.map((item) => `<tr><td>${esc(item.country_zh)}</td><td>${esc(item.region)}</td><td>${esc(item.name)}</td><td>${esc(item.date)}</td><td><span class="table-pill ${item.legal === false ? "nonlegal" : "legal"}">${item.legal === true ? "是" : item.legal === false ? "否" : "未标注"}</span></td><td>${esc(item.scope)}</td><td>${esc(item.scope_detail || "-")}</td><td>${esc(item.remark || "-")}</td></tr>`).join("");
  $("#detailOverflow").textContent = records.length > 200 ? `还有 ${records.length - 200} 条，请缩小筛选范围` : "";
}

function applyRegion(region) {
  selectedRegion = region;
  detailFilters.country = "";
  selectedGlobalDate = firstHolidayDate(region) || `${YEAR}-01-01`;
  selectedGlobalMonth = dateObj(selectedGlobalDate).getMonth();
  renderRegionFilter();
  renderGlobalCalendar();
  renderGlobalDayDetails();
  renderDetailFilters();
  renderDetailTable();
}

function bindControls() {
  $("#countrySearch").addEventListener("input", (event) => renderSuggestions(event.target.value));
  $("#searchForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const query = $("#countrySearch").value.trim().toLowerCase();
    const match = countries.find((country) => countrySearchText(country).includes(query));
    if (match) selectCountry(match.id, { scroll: true });
    else renderSuggestions(query);
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search-box")) $("#suggestions").classList.remove("open");
  });
  $("#regionFilter").addEventListener("change", (event) => applyRegion(event.target.value));
  $("#globalPrevMonth").addEventListener("click", () => {
    selectedGlobalMonth = (selectedGlobalMonth + 11) % 12;
    renderGlobalCalendar();
  });
  $("#globalNextMonth").addEventListener("click", () => {
    selectedGlobalMonth = (selectedGlobalMonth + 1) % 12;
    renderGlobalCalendar();
  });
  $("#globalFirstHoliday").addEventListener("click", () => {
    selectedGlobalDate = firstHolidayDate() || `${YEAR}-01-01`;
    selectedGlobalMonth = dateObj(selectedGlobalDate).getMonth();
    renderGlobalCalendar();
    renderGlobalDayDetails();
  });
  $("#detailCountryFilter").addEventListener("change", (event) => { detailFilters.country = event.target.value; renderDetailTable(); });
  $("#detailMonthFilter").addEventListener("change", (event) => { detailFilters.month = event.target.value; renderDetailTable(); });
  $("#detailScopeFilter").addEventListener("change", (event) => { detailFilters.scope = event.target.value; renderDetailTable(); });
  $("#detailSearch").addEventListener("input", (event) => { detailFilters.query = event.target.value; renderDetailTable(); });
}

updateStaticCounts();
renderQuick();
renderMapDots();
initGlobe();
selectCountry(selectedId);
renderRegionFilter();
renderGlobalCalendar();
renderGlobalDayDetails();
renderDetailFilters();
renderDetailTable();
bindControls();
