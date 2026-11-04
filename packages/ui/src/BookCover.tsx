interface BookCoverProps {
  title: string;
  coverDataUrl?: string;
  className?: string;
}

export function BookCover({ title, coverDataUrl, className = "" }: BookCoverProps) {
  return (
    <div className={`libris-book-cover ${className}`.trim()} aria-hidden={!!coverDataUrl}>
      {coverDataUrl ? (
        <img src={coverDataUrl} alt="" />
      ) : (
        <p className="fallback-title">{title}</p>
      )}
    </div>
  );
}
