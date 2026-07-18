(() => {
  "use strict";

  const body = document.body;
  const slides = [...document.querySelectorAll("main > .slide")];
  const rail = document.querySelector(".section-rail");
  const progress = document.querySelector(".progress-bar");
  const counter = document.querySelector(".deck-counter");
  const previousButton = document.querySelector("[data-action='previous']");
  const nextButton = document.querySelector("[data-action='next']");
  const modeButton = document.querySelector("[data-action='mode']");
  const lightbox = document.querySelector(".lightbox");
  const lightboxImage = lightbox?.querySelector("img");
  let activeIndex = Math.max(0, slides.findIndex((slide) => `#${slide.id}` === location.hash));

  function titleFor(slide, index) {
    return slide.dataset.title || slide.querySelector("h1, h2")?.textContent?.trim() || `Section ${index + 1}`;
  }

  const dots = slides.map((slide, index) => {
    const dot = document.createElement("button");
    dot.className = "rail-dot";
    dot.type = "button";
    dot.setAttribute("aria-label", `${index + 1}. ${titleFor(slide, index)}`);
    dot.addEventListener("click", () => goTo(index));
    rail?.append(dot);
    return dot;
  });

  function updateUi(index, replaceHash = true) {
    activeIndex = Math.max(0, Math.min(slides.length - 1, index));
    slides.forEach((slide, slideIndex) => slide.classList.toggle("active", slideIndex === activeIndex));
    dots.forEach((dot, dotIndex) => dot.setAttribute("aria-current", dotIndex === activeIndex ? "true" : "false"));
    if (counter) counter.textContent = `${String(activeIndex + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
    if (progress) progress.style.width = `${((activeIndex + 1) / slides.length) * 100}%`;
    previousButton?.toggleAttribute("disabled", activeIndex === 0);
    nextButton?.toggleAttribute("disabled", activeIndex === slides.length - 1);
    if (replaceHash && slides[activeIndex]?.id) history.replaceState(null, "", `#${slides[activeIndex].id}`);
    document.title = `${titleFor(slides[activeIndex], activeIndex)} · ${body.dataset.deckTitle || "Unreal Helper"}`;
  }

  function goTo(index) {
    updateUi(index);
    if (!body.classList.contains("deck-mode")) {
      slides[activeIndex]?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function setMode(deckMode) {
    body.classList.toggle("deck-mode", deckMode);
    modeButton?.setAttribute("aria-pressed", deckMode ? "true" : "false");
    if (modeButton) modeButton.innerHTML = deckMode ? "<span aria-hidden='true'>☷</span><span class='chip-label'>Scroll view</span>" : "<span aria-hidden='true'>▣</span><span class='chip-label'>Deck view</span>";
    localStorage.setItem("unreal-helper-presentation-mode", deckMode ? "deck" : "scroll");
    updateUi(activeIndex, false);
  }

  previousButton?.addEventListener("click", () => goTo(activeIndex - 1));
  nextButton?.addEventListener("click", () => goTo(activeIndex + 1));
  modeButton?.addEventListener("click", () => setMode(!body.classList.contains("deck-mode")));

  addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.key === "Escape" && lightbox?.classList.contains("open")) {
      closeLightbox();
      return;
    }
    if (!body.classList.contains("deck-mode")) return;
    if (["ArrowRight", "PageDown", " "].includes(event.key)) {
      event.preventDefault();
      goTo(activeIndex + 1);
    } else if (["ArrowLeft", "PageUp"].includes(event.key)) {
      event.preventDefault();
      goTo(activeIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(slides.length - 1);
    }
  });

  const observer = new IntersectionObserver((entries) => {
    if (body.classList.contains("deck-mode")) return;
    const visible = entries.filter((entry) => entry.isIntersecting).sort((left, right) => right.intersectionRatio - left.intersectionRatio)[0];
    if (!visible) return;
    const index = slides.indexOf(visible.target);
    if (index >= 0) updateUi(index);
  }, { threshold: [0.35, 0.6, 0.8] });
  slides.forEach((slide) => observer.observe(slide));

  document.querySelectorAll(".command").forEach((command) => {
    const button = document.createElement("button");
    button.className = "copy-button";
    button.type = "button";
    button.textContent = "Copy";
    button.addEventListener("click", async () => {
      const source = command.querySelector("code")?.textContent || command.textContent || "";
      await navigator.clipboard.writeText(source.trim());
      button.textContent = "Copied";
      setTimeout(() => { button.textContent = "Copy"; }, 1200);
    });
    command.append(button);
  });

  function openLightbox(source, alt) {
    if (!lightbox || !lightboxImage) return;
    lightboxImage.src = source;
    lightboxImage.alt = alt;
    lightbox.classList.add("open");
    lightbox.setAttribute("aria-hidden", "false");
    lightbox.querySelector("button")?.focus();
  }

  function closeLightbox() {
    lightbox?.classList.remove("open");
    lightbox?.setAttribute("aria-hidden", "true");
  }

  document.querySelectorAll(".screenshot img").forEach((image) => {
    image.addEventListener("click", () => openLightbox(image.currentSrc || image.src, image.alt));
  });
  lightbox?.querySelector("button")?.addEventListener("click", closeLightbox);
  lightbox?.addEventListener("click", (event) => {
    if (event.target === lightbox) closeLightbox();
  });

  const checklistKey = `unreal-helper-checklist-${body.dataset.audience || "general"}`;
  const storedChecks = new Set(JSON.parse(localStorage.getItem(checklistKey) || "[]"));
  document.querySelectorAll(".check-item input").forEach((input) => {
    if (storedChecks.has(input.id)) input.checked = true;
    input.addEventListener("change", () => {
      if (input.checked) storedChecks.add(input.id);
      else storedChecks.delete(input.id);
      localStorage.setItem(checklistKey, JSON.stringify([...storedChecks]));
    });
  });

  const initialMode = new URLSearchParams(location.search).get("mode") || localStorage.getItem("unreal-helper-presentation-mode");
  setMode(initialMode === "deck");
  updateUi(activeIndex, false);
})();
