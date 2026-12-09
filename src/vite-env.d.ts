/// <reference types="vite/client" />

declare module 'virtual:study-data' {
  const days: import('./types').DayData[];
  export default days;
}
