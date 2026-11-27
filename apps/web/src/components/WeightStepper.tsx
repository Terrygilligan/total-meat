import { useTranslation } from 'react-i18next';

interface Props {
  qty: number;
  onChange: (qty: number) => void;
  unit: 'kg' | 'piece';
  stepKg?: number;
  min?: number;
  max?: number;
}

export default function WeightStepper({ qty, onChange, unit, stepKg = 0.5, min = 0.5, max }: Props) {
  const { t } = useTranslation();
  const step = unit === 'kg' ? stepKg : 1;
  const bump = (d: number) => {
    const next = Math.round((qty + d * step) * 1000) / 1000;
    if (next >= min && (!max || next <= max)) onChange(next);
  };
  return (
    <span className="stepper">
      <button type="button" onClick={() => bump(-1)} aria-label="-">−</button>
      <span className="qty">
        {unit === 'kg' ? qty.toFixed(step < 1 ? 1 : 0) : qty} {t(`product.${unit === 'kg' ? 'kg' : 'pieces'}`)}
      </span>
      <button type="button" onClick={() => bump(1)} aria-label="+">+</button>
    </span>
  );
}
