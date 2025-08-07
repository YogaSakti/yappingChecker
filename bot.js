import TelegramBot from 'node-telegram-bot-api';
import { TwitterOpenApi } from 'twitter-openapi-typescript';
import fs from 'fs/promises';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Bot configuration
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

const ShowUserLimit = 100;

if (!BOT_TOKEN) {
    console.error('❌ Please set TELEGRAM_BOT_TOKEN environment variable');
    console.error('💡 Copy .env.example to .env and add your bot token');
    process.exit(1);
}

// Create bot instance
const bot = new TelegramBot(BOT_TOKEN, { polling: true });

// Enhanced sleep function with countdown display (reused from replyCatcher.js)
const sleepLoop = async (milliseconds, callback) => {
    const seconds = Math.ceil(milliseconds / 1000);
    for (let i = seconds; i > 0; i--) {
        if (callback) await callback(i);
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
};

// Enhanced rate limit handler with retry logic (reused from replyCatcher.js)
let retryCount = 0;
const MAX_RETRIES = 3;

TwitterOpenApi.fetchApi = async (...args) => {
    const res = await fetch(...args);
    
    // Handle rate limiting (429)
    if (res.status === 429) {
        retryCount++;
        console.log(`\n⚠️  Rate limit exceeded (429) - Attempt ${retryCount}/${MAX_RETRIES}`);
        
        if (retryCount > MAX_RETRIES) {
            throw new Error('Max retry attempts exceeded for rate limiting');
        }
        
        // Extract wait time from headers
        const resetTime = res.headers.get('X-Rate-Limit-Reset');
        const retryAfter = res.headers.get('Retry-After');
        const remaining = res.headers.get('X-Rate-Limit-Remaining');
        
        console.log('📊 Rate limit info:');
        console.log(`   - Remaining requests: ${remaining || 'unknown'}`);
        console.log(`   - Reset time: ${resetTime || 'unknown'}`);
        console.log(`   - Retry after: ${retryAfter || 'unknown'}`);
        
        let waitTime;
        if (resetTime) {
            waitTime = Number(resetTime) * 1000 - Date.now();
        } else if (retryAfter) {
            waitTime = Number(retryAfter) * 1000;
        } else {
            // Exponential backoff
            waitTime = Math.min(60000 * Math.pow(2, retryCount - 1), 900000); // Max 15 minutes
        }
        
        waitTime = Math.max(waitTime, 1000); // Minimum 1 second
        
        console.log(`🕐 Waiting ${Math.ceil(waitTime / 1000)} seconds for rate limit reset...`);
        
        await sleepLoop(waitTime, async (remainingSeconds) => {
            process.stdout.write(`\r⏳ Rate limit cooldown: ${remainingSeconds} seconds remaining...`);
        });
        
        console.log('\n🔄 Retrying request...');
        
        // Reset retry count on successful wait
        const retryResult = await fetch(...args);
        if (retryResult.status !== 429) {
            retryCount = 0; // Reset on success
        }
        return retryResult;
    }
    
    // Handle other HTTP errors
    if (!res.ok && res.status !== 429) {
        console.log(`⚠️  HTTP ${res.status}: ${res.statusText}`);
        
        // For certain errors, we might want to retry
        if (res.status >= 500 && res.status < 600) {
            console.log('🔄 Server error, retrying in 5 seconds...');
            await new Promise(resolve => setTimeout(resolve, 5000));
            return fetch(...args);
        }
    }
    
    // Reset retry count on any successful response
    if (res.ok) {
        retryCount = 0;
    }
    
    return res;
};

// Function to extract tweet ID from URL
function extractTweetId(url) {
    // Match various Twitter/X URL formats
    const patterns = [
        /(?:twitter\.com|x\.com)\/\w+\/status\/(\d+)/,
        /status\/(\d+)/,
        /^(\d+)$/ // Direct tweet ID
    ];
    
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match) {
            return match[1];
        }
    }
    
    return null;
}

// Function to check tweet interactions
async function checkTweetInteractions(tweetUrl) {
    try {
        console.log(`🔍 Processing tweet: ${tweetUrl}`);
        
        const tweetId = extractTweetId(tweetUrl);
        if (!tweetId) {
            throw new Error('Invalid tweet URL format');
        }
        
        console.log(`🎯 Extracted tweet ID: ${tweetId}`);
        
        // Load Twitter API credentials
        console.log('🍪 Loading cookies...');
        const data = await fs.readFile('cookies.json', 'utf-8');
        const parsed = JSON.parse(data);
        const cookies = parsed;
        
        if (!Array.isArray(cookies) || !cookies.every(c => c.name && c.domain && c.value)) {
            throw new Error('Invalid cookie format in cookies.json');
        }
        
        const api = new TwitterOpenApi();
        api.setAdditionalApiHeaders({
            'sec-ch-ua-platform': '"Windows"',
        });
        
        const json = Object.fromEntries(
            cookies.filter((e) => ['.twitter.com', '.x.com'].includes(e.domain)).map((e) => [e.name, e.value]),
        );
        
        const client = await api.getClientFromCookies(json);
        const tweetApi = client.getTweetApi();
        
        console.log('📡 Fetching tweet data...');
        const fetchResponse = await tweetApi.getTweetDetail({ focalTweetId: tweetId });
        const tweetData = fetchResponse.data.data;

        const originalTweet = tweetData[0]; 
        const originalTweetReplyCounts = originalTweet.raw.result.legacy.replyCount;
        console.log(`📊 Original Tweet Reply Count: ${originalTweetReplyCounts}`);
        
        // Remove original tweet
        tweetData.shift();
        console.log(`📄 First page: ${tweetData.length} replies`);

        // Implement robust pagination with rate limit handling
        const allReplies = [...tweetData];
        let cursor = fetchResponse.data.cursor?.bottom?.value;
        let pageCount = 1;
        
        // Limit to prevent excessive API calls for very popular tweets
        const MAX_REPLIES = 1000;
        
        while (cursor && allReplies.length < originalTweetReplyCounts && allReplies.length < MAX_REPLIES) {
            pageCount++;
            console.log(`📖 Page ${pageCount}: Fetching more replies... (${allReplies.length}/${Math.min(originalTweetReplyCounts, MAX_REPLIES)})`);
            
            try {
                const nextPageResponse = await tweetApi.getTweetDetail({
                    focalTweetId: tweetId,
                    cursor: cursor
                });
                
                const nextPageData = nextPageResponse.data.data.filter(tweet => 
                    tweet.restId !== tweetId && !tweet.promotedMetadata
                );
                
                if (nextPageData.length === 0) {
                    console.log('📄 No more replies found, breaking pagination');
                    break;
                }
                
                allReplies.push(...nextPageData);
                console.log(`✅ Page ${pageCount}: Added ${nextPageData.length} more replies`);
                
                cursor = nextPageResponse.data.cursor?.bottom?.value;
                
                if (!cursor) {  
                    console.log('🔚 No more cursor available, stopping pagination');
                    break;
                }
                
                // Respectful delay between requests
                await new Promise(resolve => setTimeout(resolve, 1000));
                
            } catch (paginationError) {
                console.error('❌ Error during pagination:', paginationError.message);
                
                if (paginationError.message.includes('Max retry attempts exceeded')) {
                    console.log('🛑 Stopping due to too many rate limit retries');
                    break;
                }
                
                // For other errors, continue trying
                console.log('🔄 Continuing to next page...');
                break;
            }
        }
        
        console.log(`🎉 Extraction completed!`);
        console.log(`📊 Final result: Fetched ${allReplies.length} replies out of ${originalTweetReplyCounts} total replies`);

        // Extract only screen names and full text
        const cleanReplies = allReplies.map((tweet, index) => {
            try {
                const screenName = tweet.raw.result.core.userResults.result.legacy.screenName;
                const fullText = tweet.raw.result.legacy.fullText;
                
                return {
                    id: index + 1,
                    screenName: screenName,
                    fullText: fullText
                };
            } catch (error) {
                console.warn(`⚠️  Failed to extract data from reply ${index + 1}:`, error.message);
                return {
                    id: index + 1,
                    screenName: 'unknown',
                    fullText: 'failed to extract'
                };
            }
        });

        // Get unique users who interacted
        const uniqueUsers = cleanReplies
            .filter(reply => reply.screenName !== 'unknown')
            .reduce((unique, reply) => {
                if (!unique.find(user => user.screenName === reply.screenName)) {
                    unique.push(reply);
                }
                return unique;
            }, []);

        return {
            success: true,
            totalReplies: originalTweetReplyCounts,
            fetchedReplies: allReplies.length,
            interactions: uniqueUsers.length,
            users: uniqueUsers,
            tweetUrl: tweetUrl,
            tweetId: tweetId
        };
        
    } catch (error) {
        console.error('❌ Error checking tweet interactions:', error.message);
        return {
            success: false,
            error: error.message
        };
    }
}

// Format the response message
function formatResponse(result) {
    if (!result.success) {
        return `❌ Error: ${result.error}`;
    }
    
    const { interactions, users, tweetUrl, totalReplies, fetchedReplies } = result;
    
    let message = `🎉 Your post reached ${totalReplies} engagement!\n\n`;
    message += `📝 Post:\n${tweetUrl}\n\n`;
    message += `📊 Number of Interactions: ${interactions}\n`;
    
    if (fetchedReplies < totalReplies) {
        message += `📈 Total Replies: ${totalReplies} (showing ${fetchedReplies} fetched)\n`;
    }
    
    message += `\n👥 Users Interacted:\n`;
    
    // Show up to ShowUserLimit users to prevent message being too long
    const displayUsers = users.slice(0, ShowUserLimit);
    
    displayUsers.forEach((user, index) => {
        message += `${index + 1}. ${user.screenName} 👤\n`;
    });
    
    if (users.length > ShowUserLimit) {
        message += `\n... and ${users.length - ShowUserLimit} more users`;
    }
    
    // Telegram message limit is 4096 characters
    if (message.length > 4000) {
        const truncatedMessage = message.substring(0, 3900) + '\n\n... (message truncated due to length)';
        return truncatedMessage;
    }
    
    return message;
}

// Bot command handlers
bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    const welcomeMessage = `
🤖 Welcome to Twitter Interaction Checker Bot!

📋 Usage:
Send me a Twitter/X URL in this format:
\`/check https://x.com/username/status/1234567890\`

🔍 I'll analyze the tweet and show you:
• Number of interactions (replies)
• List of users who interacted
• Engagement statistics

📝 Example:
\`/check https://x.com/prastianhd_/status/1953048423076381010\`

⚡ Let's get started!
    `;
    
    bot.sendMessage(chatId, welcomeMessage, { parse_mode: 'Markdown', disable_web_page_preview: true });
});

bot.onText(/\/help/, (msg) => {
    const chatId = msg.chat.id;
    const helpMessage = `
🔧 Twitter Interaction Checker Bot Help

📋 Available Commands:
• \`/start\` - Show welcome message
• \`/help\` - Show this help message
• \`/check [URL]\` - Check interactions for a tweet

📝 URL Formats Supported:
• \`https://twitter.com/user/status/123456\`
• \`https://x.com/user/status/123456\`
• \`123456\` (direct tweet ID)

⚠️ Important Notes:
• The bot needs valid Twitter cookies to work
• Large tweets may take longer to process
• Rate limits may apply for popular tweets

🛠️ Need more help? Contact the administrator.
    `;
    
    bot.sendMessage(chatId, helpMessage, { parse_mode: 'Markdown', disable_web_page_preview: true });
});

bot.onText(/\/check (.+)/, async (msg, match) => {
    const chatId = msg.chat.id;
    const tweetUrl = match[1].trim();
    
    console.log(`📨 Received check request from ${msg.from.username || msg.from.first_name}: ${tweetUrl}`);
    
    // Send processing message
    const processingMsg = await bot.sendMessage(chatId, '🔄 Processing your request... This may take a few moments.');
    
    try {
        // Check the tweet interactions
        const result = await checkTweetInteractions(tweetUrl);
        
        // Format and send the response
        const responseMessage = formatResponse(result);
        
        // Delete processing message and send result
        await bot.deleteMessage(chatId, processingMsg.message_id);
        await bot.sendMessage(chatId, responseMessage, { disable_web_page_preview: true });

        console.log(`✅ Successfully processed request for ${msg.from.username || msg.from.first_name}`);
        
    } catch (error) {
        console.error('❌ Error processing request:', error.message);
        
        // Delete processing message and send error
        await bot.deleteMessage(chatId, processingMsg.message_id);
        await bot.sendMessage(chatId, `❌ Error processing your request: ${error.message}`, { disable_web_page_preview: true });
    }
});

// Handle invalid commands
bot.on('message', (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;
    
    // Skip if it's a command we handle
    if (text && (text.startsWith('/start') || text.startsWith('/help') || text.startsWith('/check'))) {
        return;
    }
    
    // Skip non-text messages
    if (!text) {
        return;
    }
    
    const errorMessage = `
❓ I didn't understand that command.

📋 Available commands:
• \`/start\` - Get started
• \`/help\` - Show help
• \`/check [URL]\` - Check tweet interactions

💡 Example: \`/check https://x.com/user/status/123456\`
    `;
    
    bot.sendMessage(chatId, errorMessage, { disable_web_page_preview: true });
});

// Error handling
bot.on('error', (error) => {
    console.error('❌ Telegram bot error:', error);
});

bot.on('polling_error', (error) => {
    console.error('❌ Polling error:', error);
});

// Start the bot
console.log('🚀 Starting Telegram bot...');
console.log('🤖 Bot is running and waiting for messages...');
console.log('📱 Send /start to begin or /help for commands');

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n🛑 Shutting down bot...');
    bot.stopPolling();
    process.exit(0);
});

process.on('SIGTERM', () => {
    console.log('\n🛑 Shutting down bot...');
    bot.stopPolling();
    process.exit(0);
});
