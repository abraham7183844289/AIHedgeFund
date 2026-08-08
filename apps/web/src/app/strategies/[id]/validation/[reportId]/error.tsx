"use client";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="error-state">
      <p>Couldn&apos;t load the validation report: {error.message}</p>
      <button type="button" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
