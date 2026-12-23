// A persistent check-for-updates control; no GitHub UI or reinstall needed.
// The user's journal remains in localStorage and is never reset by updates.
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    const host = document.querySelector(".wrap");
    if (!host) return;
    const container = document.createElement("div");
    container.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0 14px";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "ПРОВЕРИТЬ ОБНОВЛЕНИЯ";
    button.className = "secondary";
    const status = document.createElement("span");
    status.style.cssText = "font-size:12px;color:#b9c1cb";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    container.append(button, status);
    host.prepend(container);
    let registration = null;
    let activating = false;
    let checking = false;
    let wantsUpdate = false;
    const message = (s) => { status.textContent = s; };
    const activate = () => {
      if (activating || !registration?.waiting) return false;
      activating = true;
      message("Обновление найдено. Устанавливаю...");
      // Attach before posting ACTIVATE, or the controller change can be lost.
      navigator.serviceWorker.addEventListener(
        "controllerchange", () => location.reload(), { once: true }
      );
      registration.waiting.postMessage({ type: "ACTIVATE" });
      return true;
    };
    const onInstalled = (worker) => {
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") {
          if (wantsUpdate && activate()) return;
          if (!navigator.serviceWorker.controller)
            message("Приложение установлено для работы офлайн.");
          else if (registration?.waiting)
            message("Доступна новая версия. Нажми «Проверить обновления».");
        }
        if (worker.state === "redundant")
          message("Не удалось установить обновление. Попробуй ещё раз.");
      });
    };
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        registration = reg;
        // Automatic service-worker discovery: activation only after the user
        // presses the persistent control, or if this is a newly-installed PWA.
        if (reg.waiting) message("Доступна новая версия. Нажми «Проверить обновления».");
        reg.addEventListener("updatefound", () => {
          message("Загружаю новую версию...");
          onInstalled(reg.installing);
        });
        if (reg.installing) onInstalled(reg.installing);
        button.onclick = async () => {
          if (checking || activating) return;
          checking = true;
          wantsUpdate = true;
          button.disabled = true;
          message("Проверяю GitHub Pages...");
          try {
            // Apply a previously installed update without another network call.
            if (activate()) return;
            await reg.update();
            if (activate()) return;
            if (reg.installing) {
              message("Новая версия загружается...");
            } else {
              message("Установлена последняя доступная версия.");
            }
          } catch {
            message("Не удалось проверить обновление. Проверь интернет.");
          } finally {
            checking = false;
            if (!activating) button.disabled = false;
          }
        };
      })
      .catch(() => {
        button.disabled = true;
        message("Проверка обновлений недоступна.");
      });
  });
}
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  const b = document.getElementById("install");
  if (b) b.style.display = "block";
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  const b = document.getElementById("install");
  if (b) b.style.display = "none";
});
window.addEventListener("DOMContentLoaded", () => {
  const b = document.getElementById("install");
  if (b)
    b.onclick = async () => {
      if (installPrompt) {
        await installPrompt.prompt();
        installPrompt = null;
      } else alert("В меню Chrome выбери «Установить приложение».");
    };
  const nav = document.createElement("nav");
  nav.className = "bottom-nav";
  nav.setAttribute("aria-label", "Главная навигация");
  for (const [href, label] of [
    ["index.html", "Журнал"],
    ["push.html", "Push"],
    ["pull.html", "Pull"],
    ["legs.html", "Legs"],
    ["analytics.html", "Прогресс"],
  ]) {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = label;
    if (location.pathname.endsWith(href))
      a.setAttribute("aria-current", "page");
    nav.append(a);
  }
  document.body.append(nav);
});
