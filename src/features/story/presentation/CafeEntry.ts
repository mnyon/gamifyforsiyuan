import { storyLampIcon } from './StoryLamp.js';

// A window onto the café. The same iron lamp marks the entrance on the desktop.
export const CAFE_ENTRY = `
  <button type="button" class="cafe-entry" aria-haspopup="dialog" hidden>
    <span class="cafe-storefront" aria-hidden="true">
      <svg viewBox="0 0 56 48" shape-rendering="crispEdges" focusable="false">
        <path fill="#342839" d="M0 0h56v48H0z"/>
        <path fill="#674136" d="M12 4h41v42H12z"/>
        <path fill="#c47948" d="M14 6h37v36H14z"/>
        <path fill="#ffce7e" d="M16 7h33v33H16z"/>
        <path fill="#ffe1a2" d="M17 10h14v12H17zm17 0h14v12H34z"/>
        <path fill="#935136" d="M31 9h3v28h-3zM16 21h33v2H16z"/>
        <path fill="#ab503e" d="M15 8h8v8h-2v6h-2v6h-4zm27 0h8v20h-4v-6h-2v-6h-2z"/>
        <path fill="#4b2a2a" d="M9 35h46v8H9z"/>
        <path fill="#e69a54" d="M10 35h44v2H10z"/>
        <path fill="#8d4936" d="M13 38h38v3H13z"/>
        <path fill="#34212a" d="M23 26h21v6h-4v2h-2v2H27v-2h-2v-2h-2z"/>
        <path fill="#fff2d3" d="M24 26h15v6h-2v2H27v-2h-2v-2h-1zm15 1h4v4h-4v-1h2v-2h-2zM22 35h20v1H22z"/>
        <path fill="#70402f" d="M26 26h11v2H26z"/>
        <path fill="#ba5646" d="M30 29h2v1h1v-1h2v2h-1v1h-3v-1h-1z"/>
        <path class="cafe-steam" fill="#fffaf0" d="M28 24v-3h-2v-4h2v3h2v4zm7 0v-4h2v-4h-2v-2h3v7h-1v3z"/>
        <path fill="#482632" d="M7 2h46v4h3v7H6V6h1z"/>
        <path fill="#b64d43" d="M9 1h42v2h2v3h2v5H7V6h2z"/>
        <path fill="#f8cd8b" d="M15 1h6v5h-1v5h-7V6h2zm13 0h6v10h-6zm13 0h6v5h2v5h-7V6h-1z"/>
        <path fill="#602332" opacity=".32" d="M7 8h48v3H7z"/>
        <path fill="#251d2b" d="M0 43h56v5H0z"/>
        <path fill="#b77b53" d="M19 43h26v2H19zm-3 3h32v2H16z"/>
      </svg>
      ${storyLampIcon('cafe-entry-lamp', 'cafe-lamp-icon')}
    </span>
    <span class="cafe-sign"><strong>去咖啡屋</strong><span class="cafe-invitation">窗边留了座</span></span>
  </button>`;
