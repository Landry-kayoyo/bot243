/** Runs in the document head before styles or page content can paint. */
export const THEME_INIT_SCRIPT = `(function(){var theme="dark";try{if(localStorage.getItem("kaliscope-theme")==="light")theme="light";}catch(_){}document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;})();`;
