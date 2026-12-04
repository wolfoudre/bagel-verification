
const express = require("express");
const crypto = require("crypto");

const app = express();
app.use(express.json());

const {
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI,
  SESSION_SECRET
} = process.env;

// Temporary storage for testing.
// We'll add persistent database storage before launch.
const pendingStates = new Map();
const verifiedUsers = new Map();

app.get("/", (req, res) => {
  res.send("Bagel Verification is online!");
});

app.get("/login", (req, res) => {
  const state = crypto.randomBytes(32).toString("hex");

  pendingStates.set(state, Date.now());

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: "code",
    redirect_uri: REDIRECT_URI,
    scope: "identify guilds.join",
    state: state,
    prompt: "consent"
  });

  res.redirect(
    `https://discord.com/oauth2/authorize?${params}`
  );
});

app.get("/callback", async (req, res) => {
  const { code, state, error } = req.query;

  if (error) {
    return res.status(400).send("Authorization cancelled.");
  }

  const created = pendingStates.get(state);

  if (!created || Date.now() - created > 300000) {
    return res.status(400).send("Invalid or expired authorization.");
  }

  pendingStates.delete(state);

  try {
    const tokenResponse = await fetch(
      "https://discord.com/api/v10/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: REDIRECT_URI
        })
      }
    );

    const tokens = await tokenResponse.json();

    if (!tokenResponse.ok) {
      throw new Error("Token exchange failed.");
    }

    const userResponse = await fetch(
      "https://discord.com/api/v10/users/@me",
      {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`
        }
      }
    );

    const user = await userResponse.json();

    if (!userResponse.ok) {
      throw new Error("Could not identify Discord user.");
    }

    verifiedUsers.set(user.id, {
      username: user.username,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      verifiedAt: Date.now()
    });

    res.send(`
      <h1>Verification successful!</h1>
      <p>You have successfully verified with Bagel.</p>
      <p>You can return to Discord now.</p>
    `);

  } catch (err) {
    console.error(err);
    res.status(500).send("Verification failed. Please try again.");
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Bagel Verification running on port ${PORT}`);
});

