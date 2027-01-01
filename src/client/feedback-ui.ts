import { normalizeFeedback } from '../shared/feedback.ts';

export function setupFeedback(){
  const form=document.getElementById('feedback-form') as HTMLFormElement;
  const category=document.getElementById('feedback-category') as HTMLSelectElement;
  const comment=document.getElementById('feedback-comment') as HTMLTextAreaElement;
  const button=document.getElementById('feedback-submit') as HTMLButtonElement;
  const status=document.getElementById('feedback-status')!;
  const show=(text:string,success=false)=>{status.textContent=text;status.dataset.success=String(success);};
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(button.disabled)return;
    const data=normalizeFeedback({category:category.value,comment:comment.value});
    if(!data){show('Enter a comment of up to 2,000 characters.');return;}
    button.disabled=true;comment.readOnly=true;category.disabled=true;show('Sending…');
    try{
      const response=await fetch('/api/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      const result=await response.json() as {ok?:boolean;error?:string};
      if(!response.ok||!result.ok){show(result.error??'Unable to send feedback. Try again.');return;}
      comment.value='';show('Thanks! Your feedback has been saved.',true);
    }catch{show('Unable to send feedback. Your comment is still here; try again.');}
    finally{button.disabled=false;comment.readOnly=false;category.disabled=false;}
  });
}
