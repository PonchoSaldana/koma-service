interface KomaLogoProps {
  variant?: 'principal' | 'orange' | 'black' | 'pwa' | 'mark';
  className?: string;
  alt?: string;
}

const LOGO_MAP: Record<NonNullable<KomaLogoProps['variant']>, string> = {
  principal: '/brand/koma-logo-principal.webp',
  orange: '/brand/koma-orange.webp',
  black: '/brand/koma-black.webp',
  pwa: '/brand/koma-logo-pwa.webp',
  mark: '/brand/koma.webp',
};

export function KomaLogo({
  variant = 'principal',
  className = 'h-9 w-auto object-contain',
  alt = 'Koma — Software para Restaurantes',
}: KomaLogoProps) {
  return <img src={LOGO_MAP[variant]} alt={alt} className={className} />;
}
