import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type Props = Omit<ComponentProps<typeof Input>, 'onChange' | 'value' | 'type'> & {
  value: string;
  onChange: (value: string) => void;
};

// A box for the 6-digit code from the email. Keeps digits only, and offers the code from the
// email on phones (autocomplete one-time-code).
export function CodeInput({ value, onChange, className, ...rest }: Props) {
  return (
    <Input
      {...rest}
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      placeholder="123456"
      className={cn(
        'h-14 text-center text-2xl font-semibold tracking-[0.5em] tabular-nums',
        className,
      )}
    />
  );
}
