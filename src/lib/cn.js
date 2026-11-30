import { twMerge } from 'tailwind-merge';

/** Joins class names, skipping falsy values. Later Tailwind classes win over earlier ones. */
export const cn = (...parts) => twMerge(parts.flat().filter(Boolean).join(' '));
