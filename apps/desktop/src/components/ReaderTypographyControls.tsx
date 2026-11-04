import { useCallback, useId, useMemo, useState } from "react";
import { Button } from "@libris/ui";
import { t, tf, type AppLocale } from "../lib/locale";
import {
  CURATED_READING_FONTS,
  isLocalFontsApiAvailable,
  requestLocalFontFamilies,
  type LocalFontsStatus,
} from "../lib/localFonts";
import type { ReadingTypographyOverrides } from "../lib/readingTypography";
import { hasTypographyOverrides } from "../lib/readingTypography";

type Props = {
  defaultExpanded?: boolean;
  locale: AppLocale;
  overrides: ReadingTypographyOverrides;
  onChange: (next: ReadingTypographyOverrides) => void;
  onResetToProfile: () => void;
};

function patch(
  overrides: ReadingTypographyOverrides,
  key: keyof ReadingTypographyOverrides,
  value: number | string | null,
): ReadingTypographyOverrides {
  const next: ReadingTypographyOverrides = { ...overrides };
  if (value == null || value === "") {
    delete next[key];
  } else if (typeof value === "number") {
    if (key === "letterSpacingEm") next.letterSpacingEm = value;
    else if (key === "lineHeight") next.lineHeight = value;
    else if (key === "paraGapEm") next.paraGapEm = value;
    else if (key === "paraIndentEm") next.paraIndentEm = value;
  } else if (key === "fontFamily") {
    next.fontFamily = value;
  } else if (key === "bodyColor") {
    next.bodyColor = value;
  } else if (key === "headingColor") {
    next.headingColor = value;
  }
  return next;
}

export function ReaderTypographyControls({
  defaultExpanded = false,
  locale,
  overrides,
  onChange,
  onResetToProfile,
}: Props) {
  const baseId = useId();
  const [open, setOpen] = useState(() => defaultExpanded || hasTypographyOverrides(overrides));
  const [localStatus, setLocalStatus] = useState<LocalFontsStatus>(() =>
    isLocalFontsApiAvailable() ? "idle" : "unsupported",
  );
  const [localFamilies, setLocalFamilies] = useState<string[]>([]);
  const [customDraft, setCustomDraft] = useState("");
  const [customMode, setCustomMode] = useState(false);

  const selectedFamily = overrides.fontFamily ?? "";
  const curatedMatch = CURATED_READING_FONTS.find((f) => f.family === selectedFamily);
  const selectValue = customMode
    ? "custom"
    : curatedMatch
      ? curatedMatch.id
      : selectedFamily
        ? localFamilies.includes(selectedFamily)
          ? `local:${selectedFamily}`
          : "custom"
        : "default";

  const showCustomInput =
    customMode ||
    (Boolean(selectedFamily) && !curatedMatch && !localFamilies.includes(selectedFamily));

  const localOptions = useMemo(
    () => localFamilies.map((family) => ({ id: `local:${family}`, family })),
    [localFamilies],
  );

  const loadLocalFonts = useCallback(async () => {
    setLocalStatus("loading");
    const result = await requestLocalFontFamilies();
    setLocalStatus(result.status);
    setLocalFamilies(result.families);
  }, []);

  const dirty = hasTypographyOverrides(overrides);

  return (
    <div className="font-menu-typography" role="group" aria-label={t(locale, "typoFineLabel")}>
      <div className="font-menu-typography-head">
        <button
          type="button"
          className="font-menu-typography-toggle"
          aria-expanded={open}
          aria-controls={`${baseId}-panel`}
          onClick={() => setOpen((v) => !v)}
        >
          <span>{t(locale, "typoFineLabel")}</span>
          <span className="font-menu-typography-chevron" aria-hidden>
            {open ? "▾" : "▸"}
          </span>
        </button>
        {dirty && (
          <Button variant="ghost" onClick={onResetToProfile}>
            {t(locale, "typoResetProfile")}
          </Button>
        )}
      </div>

      {open && (
        <div id={`${baseId}-panel`} className="font-menu-typography-panel">
          <div className="font-menu-field">
            <label className="font-menu-label" htmlFor={`${baseId}-font`}>
              {t(locale, "fontFamily")}
            </label>
            <select
              id={`${baseId}-font`}
              className="font-menu-select"
              value={selectValue}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "default") {
                  setCustomMode(false);
                  onChange(patch(overrides, "fontFamily", null));
                  return;
                }
                if (v === "custom") {
                  setCustomMode(true);
                  setCustomDraft(selectedFamily && !curatedMatch ? selectedFamily : "");
                  return;
                }
                setCustomMode(false);
                if (v.startsWith("local:")) {
                  onChange(patch(overrides, "fontFamily", v.slice(6)));
                  return;
                }
                const curated = CURATED_READING_FONTS.find((f) => f.id === v);
                onChange(patch(overrides, "fontFamily", curated?.family || null));
              }}
            >
              {CURATED_READING_FONTS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {t(locale, opt.labelKey)}
                </option>
              ))}
              {localOptions.length > 0 && (
                <optgroup label={t(locale, "fontFamilySystemGroup")}>
                  {localOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.family}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="custom">{t(locale, "fontFamilyCustom")}</option>
            </select>
          </div>

          {showCustomInput && (
            <div className="font-menu-field">
              <label className="font-menu-label" htmlFor={`${baseId}-custom-font`}>
                {t(locale, "fontFamilyCustom")}
              </label>
              <div className="font-menu-custom-row">
                <input
                  id={`${baseId}-custom-font`}
                  className="font-menu-input"
                  type="text"
                  spellCheck={false}
                  placeholder={t(locale, "fontFamilyCustomHint")}
                  value={customDraft || (customMode ? "" : selectedFamily)}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  onBlur={() => {
                    const v = customDraft.trim();
                    setCustomMode(Boolean(v) && !CURATED_READING_FONTS.some((f) => f.family === v));
                    onChange(patch(overrides, "fontFamily", v || null));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const v = customDraft.trim();
                      setCustomMode(Boolean(v) && !CURATED_READING_FONTS.some((f) => f.family === v));
                      onChange(patch(overrides, "fontFamily", v || null));
                    }
                  }}
                />
              </div>
            </div>
          )}

          <div className="font-menu-local-fonts">
            {localStatus === "unsupported" ? (
              <p className="font-menu-hint">{t(locale, "fontLocalUnsupported")}</p>
            ) : localStatus === "denied" ? (
              <p className="font-menu-hint">{t(locale, "fontLocalDenied")}</p>
            ) : localStatus === "ready" ? (
              <p className="font-menu-hint">{tf(locale, "fontLocalReady", { n: localFamilies.length })}</p>
            ) : (
              <Button variant="ghost" disabled={localStatus === "loading"} onClick={() => void loadLocalFonts()}>
                {localStatus === "loading" ? t(locale, "fontLocalLoading") : t(locale, "fontLocalRequest")}
              </Button>
            )}
          </div>

          <NumericField
            id={`${baseId}-tracking`}
            locale={locale}
            label={t(locale, "typoLetterSpacing")}
            hint={t(locale, "typoLetterSpacingHint")}
            value={overrides.letterSpacingEm}
            min={-0.05}
            max={0.2}
            step={0.001}
            displayDigits={3}
            onChange={(n) => onChange(patch(overrides, "letterSpacingEm", n))}
          />

          <NumericField
            id={`${baseId}-lh`}
            locale={locale}
            label={t(locale, "typoLineHeightFine")}
            hint={t(locale, "typoLineHeightFineHint")}
            value={overrides.lineHeight}
            min={1.2}
            max={2.4}
            step={0.01}
            displayDigits={2}
            onChange={(n) => onChange(patch(overrides, "lineHeight", n))}
          />

          <NumericField
            id={`${baseId}-para-gap`}
            locale={locale}
            label={t(locale, "typoParaSpacing")}
            hint={t(locale, "typoParaSpacingHint")}
            value={overrides.paraGapEm}
            min={0}
            max={2.5}
            step={0.05}
            displayDigits={2}
            onChange={(n) => onChange(patch(overrides, "paraGapEm", n))}
          />

          <NumericField
            id={`${baseId}-indent`}
            locale={locale}
            label={t(locale, "typoParaIndent")}
            hint={t(locale, "typoParaIndentHint")}
            value={overrides.paraIndentEm}
            min={0}
            max={3}
            step={0.05}
            displayDigits={2}
            onChange={(n) => onChange(patch(overrides, "paraIndentEm", n))}
          />

          <div className="font-menu-field font-menu-field--colors">
            <p className="font-menu-label">{t(locale, "typoColors")}</p>
            <div className="font-menu-color-row">
              <label className="font-menu-color-label" htmlFor={`${baseId}-body-color`}>
                {t(locale, "typoBodyColor")}
              </label>
              <input
                id={`${baseId}-body-color`}
                className="font-menu-color"
                type="color"
                value={overrides.bodyColor ?? "#2c2822"}
                disabled={!overrides.bodyColor}
                onChange={(e) => onChange(patch(overrides, "bodyColor", e.target.value))}
                aria-label={t(locale, "typoBodyColor")}
              />
              <button
                type="button"
                className={`flow-chip${overrides.bodyColor ? "" : " active"}`}
                onClick={() => onChange(patch(overrides, "bodyColor", null))}
              >
                {t(locale, "typoColorAuto")}
              </button>
              {!overrides.bodyColor && (
                <button
                  type="button"
                  className="flow-chip"
                  onClick={() => onChange(patch(overrides, "bodyColor", "#2c2822"))}
                >
                  {t(locale, "typoColorCustom")}
                </button>
              )}
            </div>
            <div className="font-menu-color-row">
              <label className="font-menu-color-label" htmlFor={`${baseId}-heading-color`}>
                {t(locale, "typoHeadingColor")}
              </label>
              <input
                id={`${baseId}-heading-color`}
                className="font-menu-color"
                type="color"
                value={overrides.headingColor ?? overrides.bodyColor ?? "#2c2822"}
                disabled={!overrides.headingColor}
                onChange={(e) => onChange(patch(overrides, "headingColor", e.target.value))}
                aria-label={t(locale, "typoHeadingColor")}
              />
              <button
                type="button"
                className={`flow-chip${overrides.headingColor ? "" : " active"}`}
                onClick={() => onChange(patch(overrides, "headingColor", null))}
              >
                {t(locale, "typoColorAuto")}
              </button>
              {!overrides.headingColor && (
                <button
                  type="button"
                  className="flow-chip"
                  onClick={() =>
                    onChange(patch(overrides, "headingColor", overrides.bodyColor ?? "#2c2822"))
                  }
                >
                  {t(locale, "typoColorCustom")}
                </button>
              )}
            </div>
            <p className="font-menu-hint">{t(locale, "typoColorsHint")}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function NumericField({
  id,
  locale,
  label,
  hint,
  value,
  min,
  max,
  step,
  displayDigits,
  onChange,
}: {
  id: string;
  locale: AppLocale;
  label: string;
  hint: string;
  value: number | null | undefined;
  min: number;
  max: number;
  step: number;
  displayDigits: number;
  onChange: (n: number | null) => void;
}) {
  const active = value != null;
  const shown = active ? value : (min + max) / 2;

  return (
    <div className="font-menu-field">
      <div className="font-menu-field-head">
        <label className="font-menu-label" htmlFor={id}>
          {label}
        </label>
        <span className="font-menu-field-value" aria-live="polite">
          {active ? value!.toFixed(displayDigits) : t(locale, "typoAuto")}
        </span>
      </div>
      <input
        id={id}
        className="font-menu-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={shown}
        disabled={!active}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="font-menu-field-actions">
        <button
          type="button"
          className={`flow-chip${active ? "" : " active"}`}
          onClick={() => onChange(null)}
        >
          {t(locale, "typoAuto")}
        </button>
        {!active && (
          <button type="button" className="flow-chip" onClick={() => onChange(Number(shown.toFixed(displayDigits)))}>
            {t(locale, "typoFineTune")}
          </button>
        )}
      </div>
      <p className="font-menu-hint">{hint}</p>
    </div>
  );
}

