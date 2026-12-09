"use client";

import { GENRES, MAX_GENRES, type Genre } from "@/lib/genres";

export function GenrePicker({
  value,
  onChange,
}: {
  value: Genre[];
  onChange: (genres: Genre[]) => void;
}) {
  const atMax = value.length >= MAX_GENRES;

  function toggle(genre: Genre) {
    onChange(value.includes(genre) ? value.filter((g) => g !== genre) : [...value, genre]);
  }

  return (
    <fieldset className="w-full">
      <legend className="mb-2 text-sm font-medium">
        Genres{" "}
        <span className="font-normal text-zinc-500">
          (optional, up to {MAX_GENRES}; none selected means any genre)
        </span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {GENRES.map((genre) => {
          const selected = value.includes(genre);
          return (
            <button
              key={genre}
              type="button"
              aria-pressed={selected}
              disabled={!selected && atMax}
              onClick={() => toggle(genre)}
              className={`rounded-full border px-3 py-1 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                selected
                  ? "border-green-600 bg-green-600 text-white"
                  : "border-zinc-300 hover:border-zinc-500 dark:border-zinc-700"
              }`}
            >
              {genre}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
