import { initialOf } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Round avatar: the uploaded picture when set, otherwise the username initial
 * on the player's colour. Used everywhere a user is listed.
 */
export default function Avatar({
  username,
  color,
  avatar,
  size = 28,
  className,
}: {
  username: string;
  color?: string | null;
  avatar?: string | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-bold text-void-950",
        className
      )}
      style={{
        width: size,
        height: size,
        background: color || "#d8ff3e",
        fontSize: Math.max(9, Math.round(size * 0.38)),
      }}
    >
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar} alt={username} className="h-full w-full object-cover" />
      ) : (
        initialOf(username)
      )}
    </span>
  );
}
