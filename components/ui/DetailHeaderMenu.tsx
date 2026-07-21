import { Icon } from "@iconify/react";

export function DetailPageHeader({
  label,
  icon,
  onBack,
}: {
  label: string;
  icon: string;
  onBack: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onBack}
        className="flex items-center justify-center size-7 rounded-md hover:bg-white/6 text-white transition-colors"
        aria-label="Volver al inicio"
      >
        <Icon icon="ph:arrow-left-bold" width="13" />
      </button>
      <div className="flex items-center gap-1.5 text-white/70">
        <Icon icon={icon} width="14" aria-hidden="true" />
        <span className="text-md font-mediumtruncate">
          {label}
        </span>
      </div>
    </>
  );
}
