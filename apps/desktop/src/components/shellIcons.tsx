/** Shared stroke icons for AppShell — restrained, currentColor. */

const svgProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

export function IconReaderTools() {
  return <svg {...svgProps}><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
}

export function IconReaderFocus() {
  return <svg {...svgProps}><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" /></svg>;
}

export function IconReaderBookmark() {
  return <svg {...svgProps}><path d="M6 3h12v18l-6-4-6 4z" /></svg>;
}

export function IconLibrary() {
  return (
    <svg {...svgProps}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

export function IconStudio() {
  return (
    <svg {...svgProps}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

export function IconSettings() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v2.5M12 20.5V23M4.2 4.2l1.8 1.8M18 18l1.8 1.8M1 12h2.5M20.5 12H23M4.2 19.8l1.8-1.8M18 6l1.8-1.8" />
    </svg>
  );
}

export function IconSun() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8l1.8-1.8M18 6l1.8-1.8" />
    </svg>
  );
}

export function IconMoon() {
  return (
    <svg {...svgProps}>
      <path d="M21 14.5A8.5 8.5 0 1 1 9.5 3a7 7 0 0 0 11.5 11.5z" />
    </svg>
  );
}

const svgSm = { ...svgProps, width: 14, height: 14 };

/** Compact AI / chrome marks — same stroke language as shell. */
export function IconSpark({ size = 14 }: { size?: number }) {
  return (
    <svg {...svgProps} width={size} height={size}>
      <path d="M12 3l1.2 5.3L18 9l-4.8 1.7L12 16l-1.2-5.3L6 9l4.8-1.7L12 3z" />
    </svg>
  );
}

export function IconMinimize() {
  return (
    <svg {...svgSm}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function IconClose() {
  return (
    <svg {...svgSm}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function IconExpand() {
  return (
    <svg {...svgSm}>
      <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
    </svg>
  );
}

export function IconSend() {
  return (
    <svg {...svgSm}>
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

export function IconSpoiler() {
  return (
    <svg {...svgSm}>
      <path d="M12 3l7 9-7 9-7-9 7-9z" />
    </svg>
  );
}

export function IconNote({ size = 14 }: { size?: number }) {
  return (
    <svg {...svgProps} width={size} height={size}>
      <path d="M6 3h9l3 3v15H6V3z" />
      <path d="M15 3v3h3M8 10h8M8 14h8M8 18h5" />
    </svg>
  );
}

export function IconCheck({ size = 14 }: { size?: number }) {
  return (
    <svg {...svgProps} width={size} height={size}>
      <path d="M5 12.5l4 4 10-10" />
    </svg>
  );
}
