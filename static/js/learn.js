(function () {
  const $ = (id) => document.getElementById(id);
  const letters = JSON.parse($("letter-data").textContent);
  let current = 0;

  const buttons = letters.map((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = item.letter;
    button.addEventListener("click", () => show(index));
    $("letters").append(button);
    return button;
  });

  function showMissing(item) {
    $("letter-image").hidden = true;
    $("image-source").textContent = "";
    $("image-missing").hidden = false;
    $("image-missing").textContent = `Gambar referensi huruf ${item.letter} belum tersedia.`;
  }

  function show(index) {
    current = (index + letters.length) % letters.length;
    const item = letters[current];

    $("letter-name").textContent = `Huruf ${item.letter}`;
    $("letter-type").textContent = item.moving ? "Huruf bergerak" : "Huruf statis (sementara)";
    $("letter-description").textContent = item.description || "Penjelasan gerakan belum tersedia.";

    if (item.image) {
      const image = $("letter-image");
      image.onerror = () => showMissing(item);
      image.src = item.image;
      image.alt = `Referensi BISINDO huruf ${item.letter}`;
      image.hidden = false;
      $("image-missing").hidden = true;
      $("image-source").textContent = item.source ? `Sumber: ${item.source}` : "Sumber gambar belum dicatat.";
    } else {
      showMissing(item);
    }

    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === current)));
    history.replaceState(null, "", `#${item.letter}`);
  }

  $("search").addEventListener("input", (event) => {
    const query = event.target.value.trim().toUpperCase();
    let match = -1;
    buttons.forEach((button, i) => {
      button.hidden = query !== "" && letters[i].letter !== query;
      if (query && !button.hidden) match = i;
    });
    $("no-result").hidden = query === "" || match >= 0;
    if (match >= 0) show(match);
  });

  $("btn-prev").addEventListener("click", () => show(current - 1));
  $("btn-next").addEventListener("click", () => show(current + 1));
  document.addEventListener("keydown", (event) => {
    if (event.target.matches("input") || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft") show(current - 1);
    if (event.key === "ArrowRight") show(current + 1);
  });

  const fromHash = letters.findIndex((item) => `#${item.letter}` === location.hash.toUpperCase());
  show(Math.max(fromHash, 0));
})();
