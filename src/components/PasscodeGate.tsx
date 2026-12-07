import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

const PASSCODE_STORAGE_KEY = 'eng-study-passcode-v1';
const REQUIRED_PASSCODE = (import.meta.env.VITE_PASSCODE ?? '').trim();

export function isPasscodeUnlocked(): boolean {
  if (!REQUIRED_PASSCODE) return true;
  try {
    return localStorage.getItem(PASSCODE_STORAGE_KEY) === REQUIRED_PASSCODE;
  } catch {
    return false;
  }
}

interface PasscodeGateProps {
  onUnlock: () => void;
}

export function PasscodeGate({ onUnlock }: PasscodeGateProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input.trim() === REQUIRED_PASSCODE) {
      try {
        localStorage.setItem(PASSCODE_STORAGE_KEY, REQUIRED_PASSCODE);
      } catch {
        // Ignore storage errors
      }
      setError(false);
      onUnlock();
    } else {
      setError(true);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <form onSubmit={handleSubmit}>
          <CardHeader>
            <CardTitle className="text-xl">노랭이 보카</CardTitle>
            <CardDescription>학습을 시작하려면 비밀번호를 입력하세요.</CardDescription>
          </CardHeader>
          <CardContent className="mt-4 flex flex-col gap-3">
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              autoFocus
              placeholder="비밀번호"
              aria-invalid={error}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (error) setError(false);
              }}
            />
            {error && (
              <p className="text-sm text-destructive">비밀번호가 올바르지 않습니다.</p>
            )}
            <Button type="submit" className="w-full">
              확인
            </Button>
          </CardContent>
        </form>
      </Card>
    </div>
  );
}
