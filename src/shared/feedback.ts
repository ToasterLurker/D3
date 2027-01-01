export const FEEDBACK_CATEGORIES=['bug','suggestion','balance','other'] as const;
export type FeedbackCategory=typeof FEEDBACK_CATEGORIES[number];
export const FEEDBACK_LIMIT=2000;
export const FEEDBACK_RATE={interval:30000,perDay:10} as const;
export interface FeedbackSubmission { category:FeedbackCategory; comment:string }
export interface FeedbackRecord extends FeedbackSubmission {
  id:string; submittedAt:string; player:string; version:string; location:'hub'|'rift'|'offline';
}
export interface FeedbackRate { last:number; day:string; count:number }
export function normalizeFeedback(value:unknown):FeedbackSubmission|null {
  if(!value||typeof value!=='object')return null;
  const {category,comment}=value as Record<string,unknown>;
  if(!FEEDBACK_CATEGORIES.includes(category as FeedbackCategory)||typeof comment!=='string'||comment.length>FEEDBACK_LIMIT)return null;
  const trimmed=comment.trim();
  return trimmed?{category:category as FeedbackCategory,comment:trimmed}:null;
}
export function nextFeedbackRate(previous:FeedbackRate|undefined,now:number):FeedbackRate|null {
  const day=new Date(now).toISOString().slice(0,10), count=previous?.day===day?previous.count:0;
  if(previous&&now-previous.last<FEEDBACK_RATE.interval||count>=FEEDBACK_RATE.perDay)return null;
  return {last:now,day,count:count+1};
}
