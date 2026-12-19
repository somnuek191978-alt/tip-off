import { X } from 'lucide-react';

interface MapsQuotaBannerProps {
  visible: boolean;
  onDismiss: () => void;
}

export function MapsQuotaBanner({ visible, onDismiss }: MapsQuotaBannerProps) {
  if (!visible) return null;

  return (
    <div className="no-print sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 shadow-sm md:text-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
        <span>
          Google Maps Platform quota reached. If you are the app owner, visit{' '}
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-amber-950 underline hover:text-amber-800"
          >
            maps developer site
          </a>{' '}
          for instructions to update your account.
        </span>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded p-1 text-amber-800 hover:bg-amber-100 shrink-0"
          aria-label="ปิดการแจ้งเตือน"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
