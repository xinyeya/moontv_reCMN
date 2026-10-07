import Image from 'next/image';

export default function SiteLogo({
  size = 40,
  alt = '猫影',
  className = '',
}: {
  size?: number;
  alt?: string;
  className?: string;
}) {
  return (
    <Image
      src='/maoying_logo.png'
      alt={alt}
      width={size}
      height={size}
      className={`shrink-0 object-contain ${className}`}
    />
  );
}
