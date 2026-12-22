/* The tape rack. One tape can be in the deck at a time; the bay on the home
   page and the drawer on every page show the same deck.

   All text and links are rendered by the templates in base/includes/tape_*.html.
   This only decides what is visible: an element with data-tape-stage shows in
   those stages, and if it also has data-tape, only for that tape. */
(function () {
    "use strict";

    const LOAD_MS = 4000;
    const STEP_MS = 120;
    const all = (selector, root) => Array.from((root || document).querySelectorAll(selector));
    const drawer = document.querySelector("[data-tape-drawer]");

    if (!drawer) {
        return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const state = { tape: null, stage: "shelf", percent: 0 };
    let timer = null;
    let opener = null;

    function mix(from, to) {
        return "rgb(" + from.map((value, i) => Math.round(value + (to[i] - value) * state.percent / 100)).join(",") + ")";
    }

    function renderProgress() {
        const onShelf = state.stage === "shelf";

        all("[data-tape-percent]").forEach((el) => { el.textContent = Math.round(state.percent) + "%"; });
        all("[data-tape-bar]").forEach((el) => { el.style.width = state.percent + "%"; });
        all(".tape-loading").forEach((block) => {
            const lines = all("[data-tape-line]", block);
            const shown = 1 + Math.floor(state.percent / 100 * lines.length);
            lines.forEach((line, i) => { line.hidden = i >= shown; });
        });
        // Terminal green warms to firelight as the tape loads.
        all("[data-tape-deck]").forEach((deck) => {
            const screen = deck.querySelector("[data-tape-screen]");
            const color = onShelf ? "" : mix([35, 242, 163], [255, 178, 74]);
            deck.style.setProperty("--tape-crt", color);
            screen.style.color = color;
            screen.style.background = onShelf ? "" : mix([8, 16, 12], [30, 16, 10]);
        });
    }

    function render() {
        all("[data-tape-stage]").forEach((el) => {
            const rightTape = !el.dataset.tape || el.dataset.tape === state.tape;
            el.hidden = !(rightTape && el.dataset.tapeStage.split(" ").includes(state.stage));
        });
        all("[data-tape-load]").forEach((el) => { el.hidden = el.dataset.tapeLoad === state.tape; });
        all("[data-tape-in-deck]").forEach((el) => { el.hidden = el.dataset.tapeInDeck !== state.tape; });
        all(".tape-deck [data-tape-reel]").forEach((el) => { el.classList.toggle("tape-spin", state.stage === "loading"); });
        all("[data-tape-eject]").forEach((el) => { el.disabled = state.stage === "shelf"; });
        renderProgress();
    }

    function stopTrailer() {
        all("[data-tape-player]").forEach((el) => { el.replaceChildren(); el.hidden = true; });
        all("[data-tape-now]").forEach((el) => { el.hidden = true; });
        all(".tape-crt").forEach((el) => { el.classList.remove("is-playing"); });
        all("[data-tape-trailer]").forEach((el) => { el.classList.remove("is-on"); });
    }

    function playTrailer(button) {
        const tape = button.closest("[data-tape]").dataset.tape;
        const crt = drawer.querySelector("[data-tape-crt]");
        const picture = all("[data-tape]", crt).find((el) => el.dataset.tape === tape);
        const player = picture.querySelector("[data-tape-player]");
        const frame = document.createElement("iframe");

        stopTrailer();
        frame.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(button.dataset.tapeTrailer) + "?autoplay=1&rel=0";
        frame.title = button.dataset.tapeTrailerTitle;
        frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
        frame.allowFullscreen = true;
        // The site sends no referrer to other origins, and YouTube refuses to play without one.
        frame.referrerPolicy = "strict-origin-when-cross-origin";
        player.replaceChildren(frame);
        player.hidden = false;
        picture.querySelector("[data-tape-now-title]").textContent = button.dataset.tapeTrailerTitle;
        picture.querySelector("[data-tape-now]").hidden = false;
        crt.classList.add("is-playing");
        button.classList.add("is-on");
    }

    function eject() {
        window.clearInterval(timer);
        stopTrailer();
        Object.assign(state, { tape: null, stage: "shelf", percent: 0 });
        render();
    }

    function load(tape) {
        if (state.tape === tape) {
            return;
        }
        eject();
        if (reducedMotion.matches) {
            Object.assign(state, { tape: tape, stage: "ready", percent: 100 });
            render();
            return;
        }
        Object.assign(state, { tape: tape, stage: "loading" });
        render();
        timer = window.setInterval(function () {
            state.percent = Math.min(100, state.percent + 100 * STEP_MS / LOAD_MS);
            if (state.percent < 100) {
                renderProgress();
                return;
            }
            window.clearInterval(timer);
            state.stage = "ready";
            render();
        }, STEP_MS);
    }

    function openDrawer(button) {
        opener = button;
        drawer.hidden = false;
        document.body.classList.add("has-tape-drawer");
        drawer.querySelector("[data-tape-close]").focus();
    }

    function closeDrawer() {
        stopTrailer();
        drawer.hidden = true;
        document.body.classList.remove("has-tape-drawer");
        if (opener) {
            opener.focus();
        }
    }

    // Hiding the control that was just used would drop keyboard focus.
    function focusDeck(from) {
        const root = from.closest(".tape-bay, [data-tape-drawer]");
        const eject = root && root.querySelector("[data-tape-eject]");
        if (eject) {
            eject.focus({ preventScroll: true });
        }
    }

    document.addEventListener("click", function (event) {
        const button = event.target.closest("button");
        if (!button) {
            return;
        }
        const data = button.dataset;
        if ("tapeOpen" in data) {
            openDrawer(button);
            if (data.tapeOpen) {
                load(data.tapeOpen);
            }
        } else if ("tapeLoad" in data) {
            load(data.tapeLoad);
            focusDeck(button);
        } else if ("tapeEject" in data) {
            const tape = state.tape;
            const root = button.closest(".tape-bay, [data-tape-drawer]");
            eject();
            all("[data-tape-load]", root).filter((el) => el.dataset.tapeLoad === tape).forEach((el) => el.focus({ preventScroll: true }));
        } else if ("tapeTrailer" in data) {
            playTrailer(button);
        } else if ("tapeClose" in data) {
            closeDrawer();
        }
    });

    document.addEventListener("keydown", function (event) {
        if (drawer.hidden) {
            return;
        }
        if (event.key === "Escape") {
            closeDrawer();
        } else if (event.key === "Tab") {
            // Keep focus inside the open drawer.
            const stops = all("a[href], button:not(:disabled), iframe", drawer).filter((el) => el.offsetParent !== null);
            const first = stops[0];
            const last = stops[stops.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
    });

    render();
}());
