import { Compass } from "lucide-react";
import { Container, PageShell } from "@/components/layout";
import { ButtonLink, EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <PageShell>
      <Container className="pt-6 sm:pt-10">
        <EmptyState
          icon={<Compass />}
          title="Sahifa topilmadi"
          description="Havola eskirgan yoki manzil noto'g'ri yozilgan bo'lishi mumkin."
          action={
            <>
              <ButtonLink href="/">Bosh sahifa</ButtonLink>
              <ButtonLink href="/davra" variant="soft">
                Klublar
              </ButtonLink>
            </>
          }
        />
      </Container>
    </PageShell>
  );
}
