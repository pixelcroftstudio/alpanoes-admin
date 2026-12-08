import Dashboard from "@/components/Dashboard";

export default function Home() {
  return <Dashboard storeUrl={process.env.NEXT_PUBLIC_STORE_URL} />;
}
