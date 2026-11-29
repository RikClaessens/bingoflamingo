import { DropdownMenu } from "radix-ui";
import { Check } from "lucide-react";
import type { ComponentProps } from "react";

export function DropdownMenuContent(props: ComponentProps<typeof DropdownMenu.Content>) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content className="dropdown-content" sideOffset={8} align="end" {...props} />
    </DropdownMenu.Portal>
  );
}

export function DropdownMenuRadioItem({
  children,
  ...props
}: ComponentProps<typeof DropdownMenu.RadioItem>) {
  return (
    <DropdownMenu.RadioItem className="dropdown-item" {...props}>
      <span className="dropdown-indicator">
        <DropdownMenu.ItemIndicator>
          <Check size={16} />
        </DropdownMenu.ItemIndicator>
      </span>
      {children}
    </DropdownMenu.RadioItem>
  );
}
