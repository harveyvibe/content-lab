'use client';

import { Toaster as SonnerToaster, toast, type ToasterProps } from 'sonner';

export function Toaster({
  theme = 'system',
  position = 'bottom-right',
  richColors = true,
  ...props
}: ToasterProps) {
  return (
    <SonnerToaster
      theme={theme}
      position={position}
      richColors={richColors}
      {...props}
    />
  );
}

export { toast };
