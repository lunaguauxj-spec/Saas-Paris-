import type { ReactElement } from 'react';
import type { SVGProps } from 'react';

/** Jeu d'icônes linéaires (trait 1,75) — inline, sans dépendance. */
type P = SVGProps<SVGSVGElement> & { size?: number };

const base = (size = 18): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
});

const icon = (paths: string[]) =>
  function Icon({ size, ...rest }: P) {
    return (
      <svg {...base(size)} {...rest}>
        {paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </svg>
    );
  };

export const IHome = icon(['M3 10.5 12 3l9 7.5', 'M5 9.5V20h14V9.5', 'M10 20v-5h4v5']);
export const ICalendar = icon(['M7 3v3', 'M17 3v3', 'M4 7.5h16', 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z', 'M8 12h3', 'M8 16h6']);
export const IFootball = icon(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 7.5l3.8 2.8-1.4 4.5H9.6l-1.4-4.5Z', 'M12 3v4.5', 'M20.5 9.5l-4.7.8', 'M17.3 19l-2.9-4.2', 'M6.7 19l2.9-4.2', 'M3.5 9.5l4.7.8']);
export const ITennis = icon(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M5.6 5.6a12 12 0 0 1 0 12.8', 'M18.4 5.6a12 12 0 0 0 0 12.8']);
export const IBasketball = icon(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M3 12h18', 'M12 3v18', 'M5.6 5.6c3 2.6 3 10.2 0 12.8', 'M18.4 5.6c-3 2.6-3 10.2 0 12.8']);
export const IHockey = icon(['M6 3l5 12.5a2 2 0 0 0 1.9 1.3H20', 'M18 3l-5 12.5', 'M4 20h4', 'M16 20h4']);
export const IChart = icon(['M4 20V4', 'M4 20h16', 'M8 16v-5', 'M12 16V8', 'M16 16v-3', 'M20 16V6']);
export const ISpark = icon(['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z', 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z']);
export const IStar = icon(['M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z']);
export const IClock = icon(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 7v5l3 2']);
export const IUser = icon(['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M4 21a8 8 0 0 1 16 0']);
export const ICard = icon(['M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5Z', 'M3 10h18', 'M7 15h3']);
export const ISettings = icon(['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', 'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z']);
export const IHelp = icon(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M9.5 9.5a2.5 2.5 0 0 1 4.9.6c0 1.7-2.4 2.2-2.4 3.9', 'M12 17h.01']);
export const ILogout = icon(['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 17l-5-5 5-5', 'M5 12h11']);
export const IBell = icon(['M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8', 'M10.3 21a1.9 1.9 0 0 0 3.4 0']);
export const ISearch = icon(['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z', 'M20 20l-3.5-3.5']);
export const IMenu = icon(['M4 7h16', 'M4 12h16', 'M4 17h16']);
export const IX = icon(['M6 6l12 12', 'M18 6 6 18']);
export const IChevronRight = icon(['M9 6l6 6-6 6']);
export const ILock = icon(['M6 11h12v10H6Z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3']);
export const ICheck = icon(['M5 12.5l4.5 4.5L19 7.5']);
export const IArrowRight = icon(['M5 12h14', 'M13 6l6 6-6 6']);
export const IRefresh = icon(['M20 11a8 8 0 0 0-14.6-4.5L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.6 4.5L20 16', 'M20 20v-4h-4']);
export const IPlus = icon(['M12 5v14', 'M5 12h14']);
export const ITrash = icon(['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3']);
export const ISend = icon(['M4 12l16-8-6 16-2.5-6.5Z', 'M11.5 13.5 20 4']);
export const IShield = icon(['M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6Z', 'M9 12l2 2 4-4']);
export const IInfo = icon(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 11v5', 'M12 8h.01']);
export const IExternal = icon(['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5']);

export const SPORT_ICONS: Record<string, (p: P) => ReactElement> = { football: IFootball, tennis: ITennis, basketball: IBasketball, hockey: IHockey };
