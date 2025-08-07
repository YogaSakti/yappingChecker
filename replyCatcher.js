import { TwitterOpenApi } from 'twitter-openapi-typescript';
import fs from 'fs/promises';

// Enhanced sleep function with countdown display
const sleepLoop = async (milliseconds, callback) => {
    const seconds = Math.ceil(milliseconds / 1000);
    for (let i = seconds; i > 0; i--) {
        if (callback) await callback(i);
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
};

// Enhanced rate limit handler with retry logic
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

// Main function with enhanced logging
(async () => {
    const startTime = Date.now();
    
    try {
        console.log('🚀 Starting Twitter reply extraction with rate limit protection...');
        
        const api = new TwitterOpenApi();

        api.setAdditionalApiHeaders({
            'sec-ch-ua-platform': '"Windows"',
        });

        console.log('🍪 Loading cookies...');
        const data = await fs.readFile('cookies.json', 'utf-8');
        const parsed = JSON.parse(data);
        const cookies = parsed;
        
        if (!Array.isArray(cookies) || !cookies.every(c => c.name && c.domain && c.value)) {
            throw new Error('Invalid cookie format in cookies.json');
        }
        
        // Load user database for reply checking
        console.log('👥 Loading user database...');
        const userDataRaw = await fs.readFile('userData.json', 'utf-8');
        const userData = JSON.parse(userDataRaw);
        console.log(`📊 Loaded ${userData.length} users from database`);
        
        const json = Object.fromEntries(
            cookies.filter((e) => ['.twitter.com', '.x.com'].includes(e.domain)).map((e) => [e.name, e.value]),
        );
        
        const client = await api.getClientFromCookies(json);
        const tweetId = '1953048423076381010';

        console.log(`🎯 Target tweet: ${tweetId}`);
        
        const tweetApi = client.getTweetApi();
        
        console.log('📡 Fetching initial tweet data...');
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
        
        while (cursor && allReplies.length < originalTweetReplyCounts) {
            pageCount++;
            console.log(`📖 Page ${pageCount}: Fetching more replies... (${allReplies.length}/${originalTweetReplyCounts})`);
            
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
        
        const endTime = Date.now();
        const duration = (endTime - startTime) / 1000;
        
        console.log(`\n🎉 Extraction completed in ${duration.toFixed(1)} seconds!`);
        console.log(`📊 Final result: Fetched ${allReplies.length} replies out of ${originalTweetReplyCounts} total replies`);
        console.log(`📈 Success rate: ${((allReplies.length / originalTweetReplyCounts) * 100).toFixed(1)}%`);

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

        // Save clean data
        // await fs.writeFile('replies-clean.json', JSON.stringify(cleanReplies, null, 2));
        // console.log('📄 Clean replies (screen names & text) saved to replies-clean.json');

        // Generate summary report
        const uniqueUsers = new Set(cleanReplies.map(reply => reply.screenName).filter(name => name !== 'unknown'));

        console.log(`\n📋 Summary Report:`);
        console.log(`   - Total replies fetched: ${allReplies.length}`);
        console.log(`   - Unique users: ${uniqueUsers.size}`);
        console.log(`   - Pages processed: ${pageCount}`);
        console.log(`   - Rate limit encounters: ${retryCount > 0 ? 'Yes' : 'No'}`);

        // Check which users from database have replied
        console.log(`\n🔍 Reply Checker:`);
        
        const repliedUsers = [];
        const notRepliedUsers = [];
        
        // Create a set of screen names who replied for faster lookup
        const repliedScreenNames = new Set(cleanReplies.map(reply => reply.screenName.toLowerCase()));
        
        userData.forEach(user => {
            const twitterUsername = user.usernameTwitter.toLowerCase();
            // kalau mau tag jadikan true
            const mauTag = false;
            const telegramUsername = mauTag ? `@${user.usernameTelegram}` : user.usernameTelegram;

            if (repliedScreenNames.has(twitterUsername)) {
                repliedUsers.push({
                    twitter: user.usernameTwitter,
                    telegram: telegramUsername
                });
                console.log(`✅ ${user.usernameTwitter} (${telegramUsername}) has already replied`);
            } else {
                notRepliedUsers.push({
                    twitter: user.usernameTwitter,
                    telegram: telegramUsername
                });
                console.log(`❌ ${user.usernameTwitter} (${telegramUsername}) not yet replied`);
            }
        });
        
        // Summary of reply checker
        console.log(`\n📊 Reply Checker Summary:`);
        console.log(`   - Users who replied: ${repliedUsers.length}/${userData.length}`);
        console.log(`   - Users who haven't replied: ${notRepliedUsers.length}/${userData.length}`);
        console.log(`   - Reply rate: ${((repliedUsers.length / userData.length) * 100).toFixed(1)}%`);
        
        // Save reply checker results
        const replyCheckerResults = {
            summary: {
                totalUsers: userData.length,
                repliedCount: repliedUsers.length,
                notRepliedCount: notRepliedUsers.length,
                replyRate: ((repliedUsers.length / userData.length) * 100).toFixed(1) + '%'
            },
            repliedUsers: repliedUsers,
            notRepliedUsers: notRepliedUsers,
            generatedAt: new Date().toISOString()
        };
        
        await fs.writeFile('reply-checker-results.json', JSON.stringify(replyCheckerResults, null, 2));
        console.log('💾 Reply checker results saved to reply-checker-results.json');

    } catch (error) {
        console.error('❌ Fatal error occurred:', error.message);
        if (error.message.includes('cookies.json')) {
            console.log('💡 Make sure cookies.json exists and contains valid Twitter session cookies');
        }
    }
})();
