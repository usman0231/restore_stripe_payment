const dotenv = require("dotenv")
dotenv.config();

const mode = process.env.DEVELOPMENT_MOODE.toLowerCase();
let check = "test";
check = check.toLowerCase();

const app = {
    'sk_key': (mode == check) ? process.env.STRIPE_TEST_SECRET_KEY || false : process.env.STRIPE_SECRET_KEY || false,
    'to_email': (mode == check) ? process.env.TO_EMAIL_TEST || false : process.env.TO_EMAIL_LIVE || false,
    'from_email': (mode == check) ? process.env.FROM_EMAIL_TEST || false : process.env.TO_EMAIL_LIVE || false,
    'smptp_email': (mode == check) ? process.env.SMTP_EMAIL_TEST || false : process.env.SMTP_EMAIL_LIVE || false,
    'smptp_password': (mode == check) ? process.env.SMTP_PASSWORD_TEST || false : process.env.SMTP_PASSWORD_LIVE || false,
    'smptp_port': (mode == check) ? process.env.SMTP_PORT_TEST || false : process.env.SMTP_PORT_LIVE || false,
    'smptp_auth': (mode == check) ? process.env.SMTP_AUTH_TEST || false : process.env.STRIPE_SECRET_KEY || false,
    'jwt': (mode == check) ? process.env.JWT_SECRET_TEST || false : process.env.SMTP_AUTH_LIVE || false
};

if(!app.sk_key){
    console.log("No stripe key was provide!");
}

const stripe = require('./services/StripeService');
const filter = require('./services/filterStripe');


const getCharges = async (req, res) => {
  try {
    const charges = await stripe.StripeService(app.sk_key);
    // console.log(charges);
    const filteredData = await filter.filterStripe(charges);
  } catch (error) {
    console.error(error);
    
  }
};

getCharges();