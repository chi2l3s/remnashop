import { cn } from "cn"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor" strokeOpacity=".6"
      strokeWidth={8/3}
      strokeLinecap="round"
      className={cn("size-5", className)}
      {...props}
    >
      {Array.from({ length: 8 }, (_, index) => (
        <path key={index} d="M10 1.333v4" transform={`rotate(${index * 45} 10 10)`} opacity={index === 0 ? 1 : .03 + index * .12}/>
      ))}
    </svg>
  )
}

export { Spinner }
