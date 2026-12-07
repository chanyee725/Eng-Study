import type { DayData } from '../types';

interface DayListProps {
  days: DayData[];
  studiedSet: Set<string>;
  wrongByDay: Record<string, string[]>;
  activeDay: number | null;
  isDayPlaying: boolean;
  onSelectDay: (day: number, mode: 'study' | 'quiz' | 'wrong-quiz') => void;
  onPlayDay: (day: number) => void;
  onStartWrongReview: (mode: 'study' | 'quiz') => void;
  onResetProgress: () => void;
}

export function DayList({
  days,
  studiedSet,
  wrongByDay,
  activeDay,
  isDayPlaying,
  onSelectDay,
  onPlayDay,
  onStartWrongReview,
  onResetProgress,
}: DayListProps) {
  const totalWords = days.reduce((sum, d) => sum + d.words.length, 0);
  const totalStudied = days.reduce(
    (sum, d) => sum + d.words.filter((w) => studiedSet.has(w.id)).length,
    0,
  );
  const wrongCount = Object.values(wrongByDay).reduce(
    (sum, ids) => sum + ids.length,
    0,
  );

  return (
    <div className="container">
      <section className="summary-bar">
        <div className="summary-stats">
          <div className="stat-pill">
            <span className="stat-label">전체 학습</span>
            <strong>
              {totalStudied} / {totalWords}
            </strong>
          </div>
          <div className="stat-pill warn">
            <span className="stat-label">오답 노트</span>
            <strong>{wrongCount}단어</strong>
          </div>
        </div>
        <div className="summary-actions">
          {wrongCount > 0 && (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onStartWrongReview('study')}
              >
                오답 복습
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onStartWrongReview('quiz')}
              >
                오답 퀴즈
              </button>
            </>
          )}
          {(totalStudied > 0 || wrongCount > 0) && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onResetProgress}
            >
              진도 초기화
            </button>
          )}
        </div>
      </section>

      {totalWords === 0 && (
        <div className="empty-banner">
          <p>
            <strong>단어 파일이 없습니다.</strong> <code>data/words/day01.csv</code> ~{' '}
            <code>day30.csv</code> 또는 <code>data/words.csv</code> 파일을 추가한 뒤
            새로고침하세요.
          </p>
          <p className="muted">
            형식은 <code>samples/</code> 폴더와 <code>README.md</code>를 참고하세요.
          </p>
        </div>
      )}

      <div className="day-grid">
        {days.map((d) => {
          const count = d.words.length;
          const studied = d.words.filter((w) => studiedSet.has(w.id)).length;
          const dayWrongIds = wrongByDay[String(d.day)] ?? [];
          const wrongInDay = dayWrongIds.length;
          const pct = count > 0 ? Math.round((studied / count) * 100) : 0;
          const hasAudio =
            Boolean(d.dayAudioUrl) || d.words.some((w) => Boolean(w.audioUrl));

          return (
            <div
              key={d.day}
              className={`day-card ${count === 0 ? 'day-empty' : ''} ${
                count > 0 && studied === count ? 'day-complete' : ''
              }`}
            >
              <div className="day-card-head">
                <span className="day-title">
                  Day {String(d.day).padStart(2, '0')}
                </span>
                <div className="day-badges">
                  {d.dayAudioUrl ? (
                    <button
                      type="button"
                      className={`badge badge-audio badge-audio-btn ${
                        activeDay === d.day && isDayPlaying ? 'is-playing' : ''
                      }`}
                      onClick={() => onPlayDay(d.day)}
                      aria-label={`Day ${d.day} 배경 음원 ${
                        activeDay === d.day && isDayPlaying ? '일시정지' : '재생'
                      }`}
                    >
                      {activeDay === d.day && isDayPlaying ? '⏸ 재생중' : '▶ 음성'}
                    </button>
                  ) : (
                    hasAudio && <span className="badge badge-audio">음성</span>
                  )}
                  {wrongInDay > 0 && (
                    <span className="badge badge-wrong">오답 {wrongInDay}</span>
                  )}
                </div>
              </div>

              <div className="day-meta">
                <span>{count > 0 ? `${studied} / ${count} 단어` : '단어 없음'}</span>
                <span>{count > 0 ? `${pct}%` : '-'}</span>
              </div>

              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${pct}%` }} />
              </div>

              <div className="day-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={count === 0}
                  onClick={() => onSelectDay(d.day, 'study')}
                >
                  학습
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={count === 0}
                  onClick={() => onSelectDay(d.day, 'quiz')}
                >
                  퀴즈
                </button>
              </div>
              {wrongInDay > 0 && (
                <button
                  type="button"
                  className="btn btn-warn btn-sm day-wrong-quiz-btn"
                  onClick={() => onSelectDay(d.day, 'wrong-quiz')}
                >
                  오답 퀴즈 ({wrongInDay})
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
