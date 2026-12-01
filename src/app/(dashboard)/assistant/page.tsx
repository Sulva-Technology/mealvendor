import { VendorAssistantConversation } from '@/src/components/shared/FloatingVendorAssistant';

export default function AssistantPage() {
  return <section className="mx-auto max-w-xl py-2 sm:py-6">
    <h1 className="mb-6 text-lg font-semibold">Your shop helper</h1>
    <VendorAssistantConversation />
  </section>;
}
