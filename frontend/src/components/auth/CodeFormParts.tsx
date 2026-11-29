import { Link } from 'react-router';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// Pieces shared by the pages that ask for an emailed code (verify email, reset password)

export function StatusNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-lg bg-muted p-3 text-sm">
      {children}
    </p>
  );
}

// Only shown when we do not already know which address the code went to
export function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor="email">Email</Label>
      <Input
        id="email"
        type="email"
        autoComplete="email"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
}

export function ResendFooter({ seconds, onResend }: { seconds: number; onResend: () => void }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <button
        type="button"
        onClick={onResend}
        disabled={seconds > 0}
        className="min-h-11 font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
      >
        {seconds > 0 ? `Send a new code in ${seconds} s` : 'Send a new code'}
      </button>
      <Link to="/login" className="font-medium text-primary hover:underline">
        Back to log in
      </Link>
    </div>
  );
}
