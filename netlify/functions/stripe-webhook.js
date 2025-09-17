// netlify/functions/stripe-webhook.js

const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
const fromEmail = process.env.FROM_EMAIL;
const storeName = 'Your Store Name'; // Change this to your store's name

exports.handler = async ({ body, headers }) => {
  try {
    const event = stripe.webhooks.constructEvent(
      body,
      headers['stripe-signature'],
      webhookSecret
    );

    // We are now listening for checkout.session.completed
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const customerEmail = session.customer_details.email;

      // Get the line items (the products purchased) from the session
      const lineItems = await stripe.checkout.sessions.listLineItems(session.id, {
        expand: ['data.price.product'], // IMPORTANT: This expands the product data
      });

      // 2. Prepare the email content
      let purchasedItemsHtml = '';
      for (const item of lineItems.data) {
        const product = item.price.product;
        const productName = product.name;
        // The magic step: retrieving the download URL from the product's metadata
        const downloadUrl = product.metadata.download_url;

        if (downloadUrl) {
          purchasedItemsHtml += `
            <div style="margin-bottom: 20px;">
              <h3 style="margin-bottom: 5px;">${productName}</h3>
              <a href="${downloadUrl}" style="display: inline-block; padding: 10px 15px; background-color: #007bff; color: #ffffff; text-decoration: none; border-radius: 5px;">Download Now</a>
            </div>
          `;
        } else {
            // Handle cases where a product might be missing its download URL
            purchasedItemsHtml += `
            <div style="margin-bottom: 20px;">
              <h3 style="margin-bottom: 5px;">${productName}</h3>
              <p>Your download link will be sent shortly in a separate email.</p>
            </div>
            `;
            console.warn(`Product ${productName} (ID: ${product.id}) is missing the 'download_url' in its metadata.`);
        }
      }

      // 3. Send one consolidated email with all the links
      const { data, error } = await resend.emails.send({
        from: `${storeName} <${fromEmail}>`,
        to: [customerEmail],
        subject: `Your downloads from ${storeName} are ready!`,
        html: `
          <h1>Thank you for your order!</h1>
          <p>You can download your purchased items below:</p>
          <hr>
          ${purchasedItemsHtml}
          <p>If you have any questions, please reply to this email.</p>
        `,
      });

      if (error) {
        console.error('Error sending email:', error);
        return { statusCode: 500, body: JSON.stringify({ error: 'Failed to send email.' }) };
      }

      console.log(`Email sent successfully to ${customerEmail}.`);
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ received: true }),
    };

  } catch (err) {
    console.error(`Webhook Error: ${err.message}`);
    return {
      statusCode: 400,
      body: `Webhook Error: ${err.message}`,
    };
  }
};