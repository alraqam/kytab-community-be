import { Hammer } from "lucide-react";
import { Container, PageShell } from "@/components/layout";
import { ButtonLink, EmptyState } from "@/components/ui";

/** Temporary page for sections built in later phases. */
export function ComingSoon({ title, phase }: { title: string; phase: number }) {
  return (
    <PageShell>
      <Container className="pt-6 sm:pt-10">
        <h1 className="mb-6 text-3xl font-bold tracking-tight text-ink sm:text-[2.75rem]">{title}</h1>
        <EmptyState
          icon={<Hammer />}
          title="Bu bo'lim tayyorlanmoqda"
          description={`Sahifa ${phase}-bosqichda quriladi.`}
          action={<ButtonLink href="/" variant="soft">Bosh sahifaga</ButtonLink>}
        />
      </Container>
    </PageShell>
  );
}
