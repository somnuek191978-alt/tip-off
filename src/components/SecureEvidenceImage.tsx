import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';

interface SecureEvidenceImageProps {
  src: string;
  alt: string;
  className?: string;
}

/**
 * Renders evidence images safely. For private R2 proxy URLs (/api/evidence/...),
 * fetches the binary via apiFetch so Admin Authorization headers are sent.
 */
export function SecureEvidenceImage({ src, alt, className }: SecureEvidenceImageProps) {
  const isProtected = src.startsWith('/api/evidence/');
  const [resolvedUrl, setResolvedUrl] = useState<string>(isProtected ? '' : src);

  useEffect(() => {
    if (!isProtected) {
      setResolvedUrl(src);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    apiFetch(src)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedUrl(objectUrl);
      })
      .catch(() => {
        if (active) setResolvedUrl('');
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, isProtected]);

  if (!resolvedUrl) {
    return (
      <div
        className={`flex items-center justify-center bg-[#F1F5F9] text-[11px] text-[#64748B] ${className || ''}`}
      >
        กำลังโหลดภาพ...
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
    />
  );
}
