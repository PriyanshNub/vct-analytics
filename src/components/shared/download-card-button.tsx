import { Button } from "@/components/ui/button";

export function DownloadCardButton({ href, filename }: { href: string; filename: string }) {
  return (
    <Button variant="outline" nativeButton={false} render={<a href={href} download={filename} />}>
      Download card
    </Button>
  );
}
