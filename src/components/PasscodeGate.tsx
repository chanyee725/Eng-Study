import { useState } from 'react';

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
    <div className="passcode-screen">
      <form className="passcode-card" onSubmit={handleSubmit}>
        <h1 className="passcode-title">노랭이 보카</h1>
        <p className="muted">학습을 시작하려면 비밀번호를 입력하세요.</p>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          className="passcode-input"
          placeholder="비밀번호"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError(false);
          }}
        />
        {error && <p className="passcode-error">비밀번호가 올바르지 않습니다.</p>}
        <button type="submit" className="btn btn-primary passcode-submit">
          확인
        </button>
      </form>
    </div>
  );
}
