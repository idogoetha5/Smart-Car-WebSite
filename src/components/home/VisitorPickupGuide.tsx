import Link from 'next/link';

const choices = [
  {
    href: '/en/branches/airport',
    title: 'Ben Gurion Airport (TLV)',
    body: 'Driving straight from the airport? Share your flight number and arrival time. A representative will confirm where to meet you. Pickup and return are available 24/7 by prior arrangement for ₪150 each way.',
    action: 'Plan airport pickup or return',
  },
  {
    href: '/en/branches/telaviv',
    title: 'A few days in Tel Aviv first',
    body: 'If you plan to explore the promenade on foot, start your rental on the day you leave the city. Collect the car at 112 HaYarkon Street and ask about returning it at the airport before your flight.',
    action: 'Find the HaYarkon Street branch',
  },
  {
    href: '/en/services/delivery',
    title: 'Delivery to your hotel',
    body: 'Travelling with children or extra luggage? Give us your hotel name, street address and a time to meet. Include the number of passengers, suitcases and child seats so we can check the fit and delivery cost.',
    action: 'Check hotel delivery rates',
  },
];

export default function VisitorPickupGuide() {
  return (
    <section className="bg-[#F4F8F7] px-4 py-10 sm:px-6 sm:py-14" aria-labelledby="visitor-pickup">
      <div className="mx-auto max-w-5xl">
        <h2 id="visitor-pickup" className="text-2xl font-bold tracking-tight text-[#0D2B2B] sm:text-3xl">
          Where should you pick up your rental car in Israel?
        </h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3 md:gap-8">
          {choices.map(choice => (
            <div className="flex flex-col border-t border-[#B7D1CC] pt-4" key={choice.href}>
              <h3 className="text-lg font-bold text-[#173F3F]">{choice.title}</h3>
              <p className="mb-2 mt-2 grow text-sm leading-6 text-gray-700">{choice.body}</p>
              <Link href={choice.href} className="inline-flex min-h-11 items-center font-semibold text-[#245A55] underline underline-offset-4">
                {choice.action}
              </Link>
            </div>
          ))}
        </div>
        <div className="mt-6 rounded-2xl bg-white p-5 text-sm leading-6 text-gray-700 sm:p-6">
          <h3 className="mb-1 text-base font-bold text-[#0D2B2B]">What to bring when renting a car as a tourist</h3>
          Bring your passport, original driving licence and a credit card in the renter’s name for the deposit.
          Before flying, tell us where your licence was issued so we can confirm whether you need an International Driving Permit.
          {' '}<Link className="font-semibold text-[#245A55] underline underline-offset-4" href="/en/terms">Check driver requirements</Link>
          {' '}and{' '}<Link className="font-semibold text-[#245A55] underline underline-offset-4" href="/en/insurance">review insurance and deductibles</Link>.
        </div>
      </div>
    </section>
  );
}
