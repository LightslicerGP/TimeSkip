import { formatDate, formatMs, getOrdinalSuffix, getSolveTotalMs } from "./formatters.js";
import { getSavedTimes, recalculateRanks, saveTimes } from "./storage.js";
import { renderTimerStats } from "./timer.js";

// --- DOM Elements ---
const timesCard = document.querySelector("#times .card");
const switchSortOrderBtn = document.getElementById("switchSortOrder");
const switchSortOrderOptionsEl = document.getElementById("switchSortOrderOptions");
const sortOptionBtns = [...document.querySelectorAll("#switchSortOrderOptions .sort-option")];
const exportTimesBtn = document.getElementById("exportTimes");
const importTimesBtn = document.getElementById("importTimes");

// --- State ---
const SORT_MODES = ["newest-oldest", "oldest-newest", "quickest-slowest", "slowest-quickest"];
let currentSortIndex = 0;
let activeSolveId = null;
let pendingDeleteSolveId = null;

// --- Display Time Helper ---
function getDisplayTotalMs(solve) {
    const baseMs = getSolveTotalMs(solve);
    const isPlusTwo = String(solve.modification || "").toUpperCase() === "+2";
    return isPlusTwo ? baseMs + 2000 : baseMs;
}

export function normalizeSolvesWithIds(times) {
    let changed = false;
    const normalized = times.map((solve, idx) => {
        if (!solve.id) {
            changed = true;
            return {
                ...solve,
                id: `${solve.datetime || "solve"}-${idx}-${Math.random().toString(36).slice(2, 7)}`
            };
        }
        return solve;
    });

    if (changed) {
        saveTimes(normalized);
    }
    return normalized;
}

export function toggleModification(solveId, targetMod) {
    const times = normalizeSolvesWithIds(getSavedTimes());
    const solve = times.find((item) => item.id === solveId);
    if (!solve) return;

    const currentMod = String(solve.modification || "").toUpperCase();

    if (targetMod === "+2") {
        solve.modification = currentMod === "+2" ? "" : "+2";
    } else if (targetMod === "DNF") {
        solve.modification = currentMod === "DNF" ? "" : "DNF";
    }

    saveTimes(times);
    renderTimes();
    renderTimerStats();
}

function deleteSolveById(solveId) {
    const times = normalizeSolvesWithIds(getSavedTimes());
    const filtered = times.filter((item) => item.id !== solveId);
    saveTimes(filtered);
    renderTimes();
    renderTimerStats();
    window.dispatchEvent(new Event("timesUpdated"));
    showPopup("Deleted time");
}

// --- Popup Notification Helper ---
function showPopup(message) {
    let popup = document.querySelector(".sort-popup");
    if (!popup) {
        popup = document.createElement("div");
        popup.className = "sort-popup glassy";
        document.body.appendChild(popup);
    }

    popup.classList.remove("visible");
    popup.textContent = message;

    void popup.offsetWidth;

    popup.classList.add("visible");

    clearTimeout(popup._hideTimeout);
    popup._hideTimeout = setTimeout(() => {
        popup.classList.remove("visible");
    }, 2000);
}

// --- Sort Options Menu Helper ---
function syncSortMenuSelection() {
    const activeMode = SORT_MODES[currentSortIndex];
    sortOptionBtns.forEach((btn) => {
        btn.classList.toggle("is-selected", btn.dataset.sort === activeMode);
    });
}

export function openSortOptionsMenu() {
    if (!switchSortOrderOptionsEl) return;
    hideOptionsPopup();
    syncSortMenuSelection();
    switchSortOrderOptionsEl.parentElement?.classList.remove("button");
    switchSortOrderBtn?.classList.add("removed");
    switchSortOrderOptionsEl.classList.remove("removed");
}

export function hideSortOptionsMenu() {
    if (!switchSortOrderOptionsEl) return;
    switchSortOrderOptionsEl.classList.add("removed");
    switchSortOrderBtn?.classList.remove("removed");
    switchSortOrderOptionsEl.parentElement?.classList.add("button");
}

// --- Delete Confirmation Modal Helper ---
function getOrCreateDeleteConfirmPopup() {
    let modal = document.querySelector(".delete-confirm-popup");
    if (!modal) {
        modal = document.createElement("div");
        modal.className = "delete-confirm-popup glassy";
        modal.style.top = "50%";
        modal.style.left = "50%";
        modal.style.transform = "translate(-50%, -50%)";
        modal.innerHTML = `
            <p class="delete-confirm-text"></p>
            <div class="delete-confirm-actions">
                <button type="button" class="delete-confirm-cancel">cancel</button>
                <button type="button" class="delete-confirm-delete">delete</button>
            </div>
        `;

        modal.querySelector(".delete-confirm-cancel")?.addEventListener("click", () => {
            hideDeleteConfirmPopup();
        });

        modal.querySelector(".delete-confirm-delete")?.addEventListener("click", () => {
            if (pendingDeleteSolveId) {
                const idToDelete = pendingDeleteSolveId;
                hideDeleteConfirmPopup();
                deleteSolveById(idToDelete);
            }
        });

        document.body.appendChild(modal);
    }
    return modal;
}

export function hideDeleteConfirmPopup() {
    pendingDeleteSolveId = null;
    const modal = document.querySelector(".delete-confirm-popup");
    if (modal) {
        modal.classList.remove("open");
    }
}

export function openDeleteConfirmPopup(solve) {
    pendingDeleteSolveId = solve.id;
    const modal = getOrCreateDeleteConfirmPopup();
    const formattedTime = formatMs(getDisplayTotalMs(solve));
    const textEl = modal.querySelector(".delete-confirm-text");
    if (textEl) {
        textEl.textContent = `Are you sure you want to delete time ${formattedTime}?`;
    }
    modal.classList.add("open");
}

// --- Item Options Popup Helper ---
function getOrCreateOptionsPopup() {
    let popup = document.querySelector(".item-options-popup");
    if (!popup) {
        popup = document.createElement("div");
        popup.className = "item-options-popup glassy";
        popup.innerHTML = `
            <button type="button" class="item-option-btn" data-action="+2">+2</button>
            <button type="button" class="item-option-btn" data-action="DNF">DNF</button>
            <button type="button" class="item-option-btn" data-action="delete">Delete</button>
        `;

        popup.addEventListener("click", (event) => {
            const btn = event.target.closest(".item-option-btn");
            if (!btn || !activeSolveId) return;

            const action = btn.dataset.action;
            if (action === "+2" || action === "DNF") {
                toggleModification(activeSolveId, action);
                hideOptionsPopup();
            } else if (action === "delete") {
                const times = normalizeSolvesWithIds(getSavedTimes());
                const solve = times.find((item) => item.id === activeSolveId);
                hideOptionsPopup();
                if (solve) {
                    openDeleteConfirmPopup(solve);
                }
            }
        });

        document.body.appendChild(popup);
    }
    return popup;
}

export function hideOptionsPopup() {
    activeSolveId = null;
    const popup = document.querySelector(".item-options-popup");
    if (popup) {
        popup.classList.remove("open");
    }
}

function openOptionsPopup(svgElement, solveId) {
    activeSolveId = solveId;
    const popup = getOrCreateOptionsPopup();
    const rect = svgElement.getBoundingClientRect();

    popup.style.top = `${rect.top}px`;
    popup.style.right = `${window.innerWidth - rect.right}px`;
    popup.style.left = "auto";
    popup.classList.add("open");
}

// --- Export / Import Helpers ---
function exportTimesToJson() {
    const times = recalculateRanks(normalizeSolvesWithIds(getSavedTimes()));
    const blob = new Blob([JSON.stringify(times, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `TimeSkip-times-export-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
    showPopup("Exported JSON");
}

function importTimesFromJson() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";

    input.addEventListener("change", async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;

        try {
            const text = await file.text();
            const parsed = JSON.parse(text);

            if (!Array.isArray(parsed)) {
                showPopup("Invalid JSON format");
                return;
            }

            const validSolves = parsed
                .filter((item) => item && typeof item === "object")
                .map((item, idx) => ({
                    id: item.id || `${item.datetime || new Date().toISOString()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
                    ms: Number(item.ms) || 0,
                    seconds: Number(item.seconds) || 0,
                    minutes: Number(item.minutes) || 0,
                    category: String(item.category || "3x3"),
                    datetime: item.datetime || new Date().toISOString(),
                    modification: item.modification || "",
                    ordinalRank: 0
                }));

            saveTimes(validSolves);
            renderTimes();
            renderTimerStats();
            showPopup(`Imported ${validSolves.length} time${validSolves.length === 1 ? "" : "s"}`);
        } catch {
            showPopup("Failed to import JSON");
        }
    });

    input.click();
}

// --- Render ---
export function renderTimes() {
    if (!timesCard) return;

    hideOptionsPopup();
    let savedTimes = recalculateRanks(normalizeSolvesWithIds(getSavedTimes()));

    if (savedTimes.length === 0) {
        timesCard.innerHTML = `<p style="padding: 24px; color: #808080; text-align: center;">No solves yet</p>`;
        return;
    }

    const mode = SORT_MODES[currentSortIndex];
    savedTimes.sort((a, b) => {
        const timeA = getDisplayTotalMs(a);
        const timeB = getDisplayTotalMs(b);
        const dateA = new Date(a.datetime).getTime();
        const dateB = new Date(b.datetime).getTime();

        if (mode === "newest-oldest") return dateB - dateA;
        if (mode === "oldest-newest") return dateA - dateB;
        if (mode === "quickest-slowest") return timeA - timeB;
        if (mode === "slowest-quickest") return timeB - timeA;
        return 0;
    });

    timesCard.innerHTML = "";

    savedTimes.forEach((solve) => {
        const timeStr = formatMs(getDisplayTotalMs(solve));
        const dateStr = formatDate(solve.datetime);
        const numberStr = solve.ordinalRank ? getOrdinalSuffix(solve.ordinalRank) : "";
        const modificationStr = solve.modification || "";

        const itemDiv = document.createElement("div");
        itemDiv.className = "timelistItem";
        itemDiv.innerHTML = `
            <p class="timelistTime">${timeStr}</p>
            <p class="timelistDate">${dateStr}</p>
            <p class="timelistNumber">${numberStr}</p>
            <p class="timelistModification">${modificationStr}</p>
            <svg class="timelistOptions" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" viewBox="0 0 24 24" fill="currentColor"
                stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path stroke="none" d="M0 0h24v24H0z" fill="none" />
                <path d="M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
                <path d="M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
                <path d="M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
            </svg>
        `;

        const optionsSvg = itemDiv.querySelector(".timelistOptions");
        optionsSvg?.addEventListener("click", (event) => {
            event.stopPropagation();
            openOptionsPopup(optionsSvg, solve.id);
        });

        timesCard.appendChild(itemDiv);
    });
}

// --- Event Listeners ---
switchSortOrderBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    openSortOptionsMenu();
});

sortOptionBtns.forEach((btn) => {
    btn.addEventListener("click", (event) => {
        event.stopPropagation();
        const nextIndex = SORT_MODES.indexOf(btn.dataset.sort);
        if (nextIndex !== -1) {
            currentSortIndex = nextIndex;
            syncSortMenuSelection();
            renderTimes();
        }
        hideSortOptionsMenu();
    });
});

exportTimesBtn?.addEventListener("click", exportTimesToJson);
importTimesBtn?.addEventListener("click", importTimesFromJson);

document.addEventListener("click", (event) => {
    if (!event.target.closest(".item-options-popup") && !event.target.closest(".timelistOptions")) {
        hideOptionsPopup();
    }
    if (
        switchSortOrderOptionsEl &&
        !switchSortOrderOptionsEl.classList.contains("removed") &&
        !event.target.closest("#switchSortOrderOptions") &&
        !event.target.closest("#switchSortOrder")
    ) {
        hideSortOptionsMenu();
    }
});

syncSortMenuSelection(); 