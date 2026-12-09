export const isMobileWidth = (width: number) => width < 900;
export const stationInitials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => [...word][0] ?? '').join('').toUpperCase();
export const tintColor = (hex: string, amount = 0.16) => {
 const value = hex.replace('#', '');
 if (!/^[\da-f]{6}$/i.test(value)) return '#242735';
 const channels = [0, 2, 4].map(index => Number.parseInt(value.slice(index, index + 2), 16));
 return `#${channels.map(channel => Math.round(channel * amount + 17 * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
};
