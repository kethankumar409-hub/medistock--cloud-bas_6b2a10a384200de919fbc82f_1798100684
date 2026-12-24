document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.getElementById("mediSidebar");
  const toggleBtn = document.getElementById("sidebarToggleBtn");

  if (toggleBtn && sidebar) {
    toggleBtn.addEventListener("click", () => {
      if (window.innerWidth < 992) {
        sidebar.classList.toggle("mobile-open");
      } else {
        sidebar.classList.toggle("collapsed");
      }
    });
  }

  // Auto-dismiss transient alerts after 6 seconds
  document.querySelectorAll(".alert.auto-dismiss").forEach((el) => {
    setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 250);
    }, 6000);
  });

  // Loading indicator feedback on form submit
  document.querySelectorAll("form").forEach((form) => {
    form.addEventListener("submit", () => {
      const btn = form.querySelector("button[type='submit']");
      if (btn && !btn.dataset.noSpinner) {
        btn.disabled = true;
        btn.setAttribute("aria-busy", "true");
      }
    });
  });
});
