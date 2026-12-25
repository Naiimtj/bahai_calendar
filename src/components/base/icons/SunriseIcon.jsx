import { getIconSize } from '../../../utils/sizeIcon';

const SunriseIcon = ({
  size = 'md',
  color = 'currentColor',
  className = '',
  ...props
}) => {
  const iconSize = getIconSize(size);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={iconSize}
      height={iconSize}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      <path d="M12 2v6" />
      <path d="m8.5 5.5 3.5-3.5 3.5 3.5" />
      <path d="m4.5 9.5 2 2" />
      <path d="m19.5 9.5-2 2" />
      <path d="M7 16a5 5 0 0 1 10 0z" fill={color} stroke="none" />
      <path d="M2 15h3M19 15h3" />
      <path d="M2 18h20M5 22h14" />
    </svg>
  );
};

export default SunriseIcon;
