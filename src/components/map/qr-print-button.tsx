"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function QrPrintButton() {
  return (
    <Button type="button" onClick={() => window.print()} size="lg">
      <Printer className="h-4 w-4" aria-hidden="true" />
      <span>Cetak Halaman A4</span>
    </Button>
  );
}
