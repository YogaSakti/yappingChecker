# Yapping Checker 🐦

A powerful Twitter reply checker tool that analyzes replies to specific tweets and checks which users from a database have replied. Now includes a **Telegram Bot** for easy interaction checking!

## Features ✨

- **Telegram Bot Integration**: Check tweet interactions directly from Telegram
- **Rate Limit Protection**: Built-in rate limiting with exponential backoff and retry logic
- **Comprehensive Reply Extraction**: Fetches all replies to a specific tweet with pagination support
- **User Database Matching**: Cross-references replies against a user database
- **Progress Tracking**: Real-time progress updates with countdown timers
- **Detailed Reporting**: Generates comprehensive reports on reply statistics
- **Error Handling**: Robust error handling for network issues and API limits
- **Clean Data Export**: Exports structured data for further analysis

## Prerequisites 📋

- Node.js 16.0.0 or higher
- Valid Twitter/X session cookies
- User database in JSON format (for database checking mode)
- Telegram Bot Token (for bot mode)

## Installation 🚀

1. Clone or download this repository
2. Navigate to the project directory
3. Install dependencies:
   ```bash
   npm install
   ```

## Setup 🔧

### 1. Cookies Configuration

Create a `cookies.json` file with your Twitter/X session cookies:

```json
[
  {
    "name": "auth_token",
    "value": "your_auth_token_here",
    "domain": ".twitter.com"
  },
  {
    "name": "ct0",
    "value": "your_csrf_token_here", 
    "domain": ".twitter.com"
  }
]
```

**How to get cookies:**
1. Log into Twitter/X in your browser
2. Open Developer Tools (F12)
3. Go to Application/Storage → Cookies → twitter.com or x.com
4. Copy the required cookie values

### 2. User Database

Create a `userData.json` file with your user database:

```json
[
  {
    "usernameTwitter": "user1",
    "usernameTelegram": "@user1_telegram"
  },
  {
    "usernameTwitter": "user2", 
    "usernameTelegram": "@user2_telegram"
  }
]
```

### 3. Configure Target Tweet (Script Mode Only)

Edit `replyCatcher.js` and update the `tweetId` variable with your target tweet ID:

```javascript
const tweetId = 'your_tweet_id_here';
```

### 4. Telegram Bot Setup (Bot Mode Only)

1. **Create a Telegram Bot:**
   - Message [@BotFather](https://t.me/BotFather) on Telegram
   - Send `/newbot` and follow the instructions
   - Copy the bot token you receive

2. **Configure the Bot:**
   - Copy `.env.example` to `.env`
   - Add your bot token to the `.env` file:
   ```
   TELEGRAM_BOT_TOKEN=your_bot_token_here
   ```

## Usage 🎯

### Telegram Bot Mode (Recommended)

Start the Telegram bot:

```bash
npm run bot
```

Then interact with your bot on Telegram:

1. Find your bot on Telegram (using the username you set with BotFather)
2. Send `/start` to begin
3. Use `/check` followed by a Twitter URL:

```
/check https://x.com/******************/status/000000000000000
```

**Example Bot Response:**
```
🎉 Your post reached 20 engagement!

📝 Post:
https://x.com/******************/status/000000000000000

📊 Number of Interactions: 20

👥 Users Interacted:
1. user_123 👤
2. crypto_fan 👤
3. web3_lover 👤
4. nft_collector 👤
5. eth_trader 👤
... and more
```

### Script Mode (Database Checking)

Run the reply checker script:

```bash
npm start
```

Or use the specific script:

```bash
npm run check-replies
```

## Output 📊

### Telegram Bot Output
- **Real-time responses** in Telegram chat
- **Formatted engagement reports** with user lists
- **Error handling** with helpful messages
- **Support for various Twitter URL formats**

### Script Mode Output

### Script Mode Output

The tool generates several outputs:

### Console Output
- Real-time progress updates
- Rate limiting status
- Reply extraction progress
- User matching results
- Summary statistics

### Generated Files (Script Mode)

1. **`reply-checker-results.json`**: Complete analysis results including:
   - Summary statistics
   - Users who have replied
   - Users who haven't replied
   - Timestamps

## Available Commands 🤖

### Telegram Bot Commands
- `/start` - Welcome message and instructions
- `/help` - Show available commands and usage
- `/check [URL]` - Check interactions for a tweet

**Supported URL formats:**
- `https://twitter.com/user/status/123456`
- `https://x.com/user/status/123456`
- `123456` (direct tweet ID)

## Configuration Options ⚙️

You can modify these constants in `replyCatcher.js`:

- `MAX_RETRIES`: Maximum retry attempts for rate-limited requests (default: 3)
- Rate limit wait times and backoff strategies
- Target tweet ID
- Progress display options

## Rate Limiting 🚦

The tool includes sophisticated rate limit handling:

- **Automatic Detection**: Monitors HTTP 429 responses
- **Smart Waiting**: Uses Twitter's rate limit headers for optimal wait times
- **Exponential Backoff**: Progressive delay increases for persistent limits
- **Retry Logic**: Automatic retries with configurable limits
- **Progress Display**: Live countdown during wait periods

## Error Handling 🛡️

- **Network Errors**: Automatic retry for server errors (5xx)
- **Authentication Issues**: Clear error messages for invalid cookies
- **Data Validation**: Validates input files and data structures
- **Graceful Degradation**: Continues operation despite individual reply parsing failures

## Sample Output 📋

```
🚀 Starting Twitter reply extraction with rate limit protection...
🍪 Loading cookies...
👥 Loading user database...
📊 Loaded 50 users from database
🎯 Target tweet: 1953048423076381010
📡 Fetching initial tweet data...
📊 Original Tweet Reply Count: 245
📄 First page: 20 replies
📖 Page 2: Fetching more replies... (20/245)
✅ Page 2: Added 20 more replies

🔍 Reply Checker:
✅ user1 (@user1_telegram) has already replied
❌ user2 (@user2_telegram) not yet replied

📊 Reply Checker Summary:
   - Users who replied: 25/50
   - Users who haven't replied: 25/50
   - Reply rate: 50.0%
```

## Troubleshooting 🔧

### Common Issues

1. **Bot Token Error**
   - Ensure you've set the `TELEGRAM_BOT_TOKEN` in `.env` file
   - Get a new token from @BotFather if needed

2. **Invalid Cookies Error**
   - Ensure cookies.json has valid session cookies
   - Cookies may expire - refresh them from your browser

3. **Rate Limiting**
   - The tool handles this automatically
   - Higher limits may require longer wait times

4. **No Replies Found**
   - Verify the tweet ID/URL is correct
   - Ensure the tweet has public replies

5. **User Database Mismatch** (Script Mode)
   - Check Twitter usernames are correctly formatted (without @)
   - Ensure userData.json follows the correct structure

6. **Bot Not Responding**
   - Check if the bot is running (`npm run bot`)
   - Verify the bot token is correct
   - Ensure your internet connection is stable

## Contributing 🤝

Feel free to submit issues, feature requests, or pull requests to improve this tool.

## License 📝

This project is licensed under the MIT License.

## Disclaimer ⚠️

This tool is for educational and legitimate use cases only. Ensure you comply with Twitter's Terms of Service and API usage policies. Be respectful of rate limits and don't abuse the platform.

## Support 💬

If you encounter issues or need help:
1. Check the troubleshooting section
2. Review your configuration files
3. Ensure your Node.js version is compatible
4. Check console output for specific error messages
