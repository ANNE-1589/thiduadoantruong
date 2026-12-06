import React from 'react';
import type { Classification } from '../types/index.ts';

export const ClassificationLabel: React.FC<{ value: Classification | string }> = ({ value }) => {
  const colorClass =
    value === 'Tốt'
      ? 'text-emerald-700 font-semibold'
      : value === 'Khá'
      ? 'text-blue-700 font-semibold'
      : value === 'Đạt'
      ? 'text-amber-700 font-semibold'
      : 'text-red-700 font-semibold';

  return <span className={`text-xs whitespace-nowrap ${colorClass}`}>{value}</span>;
};
