import { toast as notify } from "sonner";
export { Toaster } from "sonner";

export const toast = {
  add({
    title,
    description,
    type,
  }: {
    title: string;
    description?: string;
    type?: "success" | "error";
  }) {
    return (type ? notify[type] : notify)(title, { description });
  },
};
