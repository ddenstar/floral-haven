import React from "react";
import { ArrowRight } from "lucide-react";

// Content the shop owner still needs to supply is wrapped in <Placeholder>.
// Search the code for "PLACEHOLDER" (or the page for the "Placeholder" badge)
// to find every spot. Never replace these with invented details.
export function Placeholder({ children, as: Tag = "div", className = "" }) {
  return (
    <Tag className={`placeholder-note ${className}`.trim()} data-placeholder="true">
      <span className="placeholder-badge">Placeholder</span>
      {children}
    </Tag>
  );
}

function Heading({ id, kicker, title, copy }) {
  return (
    <div className="section-heading">
      <p className="eyebrow">{kicker}</p>
      <h2 id={id}>{title}</h2>
      {copy && <p>{copy}</p>}
    </div>
  );
}

export function CustomOrderSection() {
  return (
    <section className="section" id="custom-order" aria-labelledby="custom-order-title">
      <Heading id="custom-order-title" kicker="Made for you" title="Order a Custom Arrangement" />
      <div className="placeholder-stack">
        {/* PLACEHOLDER: custom order process from the owner */}
        <Placeholder>
          <p>
            How custom orders work, including how to request one, how much notice is
            needed and how pricing is set, will be added once the shop confirms the process.
          </p>
        </Placeholder>
        <a className="button button-dark center-button" href="#contact">
          Contact us about a custom order <ArrowRight size={17} />
        </a>
      </div>
    </section>
  );
}

const GALLERY_SLOTS = 6;

export function GallerySection() {
  return (
    <section className="section soft-section" id="gallery" aria-labelledby="gallery-title">
      <Heading id="gallery-title" kicker="Our work" title="Gallery" />
      {/* PLACEHOLDER: photos of the shop's own arrangements */}
      <Placeholder className="placeholder-wide">
        <p>Photos of Floral Haven arrangements will appear here once the shop supplies them.</p>
      </Placeholder>
      <ul className="gallery-placeholder-grid" aria-label="Gallery photo slots (no photos yet)">
        {Array.from({ length: GALLERY_SLOTS }, (_, index) => (
          <li key={index} className="gallery-placeholder-tile">
            Photo {index + 1}
            <small>to be supplied</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Questions customers commonly ask. Answers come from the owner, except where
// the answer describes how this website already works.
const FAQ_ITEMS = [
  { question: "How far in advance should I order?" },
  { question: "Which areas do you deliver to?" },
  { question: "Are there delivery fees or taxes?" },
  { question: "Can I request specific flowers or colours?" },
  { question: "Can I change or cancel my order?" },
  {
    question: "How do rewards points work?",
    answer:
      "When you check out while signed in, you earn 1 point for every whole dollar of your order total. " +
      "At checkout you can redeem 500 points for $5 off or 1,000 points for $15 off."
  }
];

export function FaqSection() {
  return (
    <section className="section" id="faq" aria-labelledby="faq-title">
      <Heading id="faq-title" kicker="Questions" title="Frequently Asked Questions" />
      <div className="faq-list">
        {FAQ_ITEMS.map(({ question, answer }) => (
          <details key={question} className="faq-item">
            <summary>{question}</summary>
            {answer ? (
              <p>{answer}</p>
            ) : (
              /* PLACEHOLDER: answer from the owner */
              <Placeholder as="div" className="placeholder-inline">
                <p>Answer to be provided by the shop.</p>
              </Placeholder>
            )}
          </details>
        ))}
      </div>
    </section>
  );
}

export function AboutSection() {
  return (
    <section className="section soft-section" id="about" aria-labelledby="about-title">
      <Heading id="about-title" kicker="Our story" title="About Floral Haven" />
      {/* PLACEHOLDER: the owner's story */}
      <Placeholder className="placeholder-wide">
        <p>
          The story of Floral Haven, including who we are, how the shop started and what
          we care about, will be written with the owner.
        </p>
      </Placeholder>
    </section>
  );
}

const CONTACT_FIELDS = ["Address", "Phone", "Email", "Opening hours"];

export function ContactSection() {
  return (
    <section className="section" id="contact" aria-labelledby="contact-title">
      <Heading
        id="contact-title"
        kicker="Get in touch"
        title="Contact Us"
        copy="Planning an event or décor setup? Use the request form on the Decor / Environments or Events & Rentals pages."
      />
      <dl className="contact-placeholder-list">
        {CONTACT_FIELDS.map((label) => (
          <div key={label}>
            <dt>{label}</dt>
            {/* PLACEHOLDER: real contact details from the owner */}
            <dd>
              <Placeholder as="span" className="placeholder-inline">
                To be provided
              </Placeholder>
            </dd>
          </div>
        ))}
      </dl>
      <div className="contact-actions">
        <a className="button button-dark" href="#decor">Decor / Environments</a>
        <a className="button button-dark" href="#events-rentals">Events &amp; Rentals</a>
      </div>
    </section>
  );
}
