import{t as e}from"./logEntries-o_av4Km2.js";import{i as t}from"./textGenerationUtilities-CSQGDUjX.js";var n=Object.defineProperty,r=Object.defineProperties,i=Object.getOwnPropertyDescriptors,a=Object.getOwnPropertySymbols,o=Object.prototype.hasOwnProperty,s=Object.prototype.propertyIsEnumerable,c=(e,t)=>(t=Symbol[e])?t:Symbol.for(`Symbol.`+e),l=Math.pow,u=(e,t,r)=>t in e?n(e,t,{enumerable:!0,configurable:!0,writable:!0,value:r}):e[t]=r,d=(e,t)=>{for(var n in t||={})o.call(t,n)&&u(e,n,t[n]);if(a)for(var n of a(t))s.call(t,n)&&u(e,n,t[n]);return e},f=(e,t)=>r(e,i(t)),p=(e,t)=>{var n={};for(var r in e)o.call(e,r)&&t.indexOf(r)<0&&(n[r]=e[r]);if(e!=null&&a)for(var r of a(e))t.indexOf(r)<0&&s.call(e,r)&&(n[r]=e[r]);return n},m=(e,t,n)=>u(e,typeof t==`symbol`?t:t+``,n),h=(e,t,n)=>new Promise((r,i)=>{var a=e=>{try{s(n.next(e))}catch(e){i(e)}},o=e=>{try{s(n.throw(e))}catch(e){i(e)}},s=e=>e.done?r(e.value):Promise.resolve(e.value).then(a,o);s((n=n.apply(e,t)).next())}),g=function(e,t){this[0]=e,this[1]=t},_=(e,t,n)=>{var r=(e,t,i,a)=>{try{var o=n[e](t),s=(t=o.value)instanceof g,c=o.done;Promise.resolve(s?t[0]:t).then(n=>s?r(e===`return`?e:`next`,t[1]?{done:n.done,value:n.value}:n,i,a):i({value:n,done:c})).catch(e=>r(`throw`,e,i,a))}catch(e){a(e)}},i=e=>a[e]=t=>new Promise((n,i)=>r(e,t,n,i)),a={};return n=n.apply(e,t),a[c(`asyncIterator`)]=()=>a,i(`next`),i(`throw`),i(`return`),a},v=(e,t,n)=>(t=e[c(`asyncIterator`)])?t.call(e):(e=e[c(`iterator`)](),t={},n=(n,r)=>(r=e[n])&&(t[n]=t=>new Promise((n,i,a)=>(t=r.call(e,t),a=t.done,Promise.resolve(t.value).then(e=>n({value:e,done:a}),i)))),n(`next`),n(`return`),t),y={maxFileSize:0xffffffff,shardSize:0x80000000},b=0x46554747,x=`general.alignment`,S=`split.no`,C=`split.count`,w=`split.tensors.count`,T={0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8},E=class extends Error{},ee=class{constructor(e){this.bytes=e,m(this,`pos`,0),m(this,`view`),this.view=new DataView(e.buffer,e.byteOffset,e.byteLength)}need(e){if(this.pos+e>this.bytes.byteLength)throw new E}u32(){this.need(4);let e=this.view.getUint32(this.pos,!0);return this.pos+=4,e}u16(){this.need(2);let e=this.view.getUint16(this.pos,!0);return this.pos+=2,e}u64(){this.need(8);let e=Number(this.view.getBigUint64(this.pos,!0));return this.pos+=8,e}skip(e){this.need(e),this.pos+=e}str(){let e=this.u64();this.need(e);let t=new TextDecoder().decode(this.bytes.subarray(this.pos,this.pos+e));return this.pos+=e,t}skipValue(e){if(e===8)this.skip(this.u64());else if(e===9){let e=this.u32(),t=this.u64();if(e===8||e===9)for(let n=0;n<t;n++)this.skipValue(e);else this.skip(t*this.typeSize(e))}else this.skip(this.typeSize(e))}slice(e){return this.bytes.slice(e,this.pos)}typeSize(e){let t=T[e];if(t===void 0)throw Error(`Unknown GGUF type ${e}`);return t}},D=e=>{let t=new ee(e);if(t.u32()!==b)throw Error(`Not a GGUF file`);let n=t.u32();if(n<2)throw Error(`Unsupported GGUF version ${n}`);let r=t.u64(),i=t.u64(),a=[],o=32,s=0,c=``,l=``;for(let e=0;e<i;e++){let e=t.pos,n=t.str(),r=t.u32();n===x&&r===4?o=t.u32():n===C&&r===2?s=t.u16():n===`general.architecture`&&r===8?c=t.str():n===`general.type`&&r===8?l=t.str():t.skipValue(r),a.push({key:n,raw:t.slice(e)})}let u=[];for(let e=0;e<r;e++){let e=t.pos,n=t.str(),r=t.u32();t.skip(r*8+4);let i=t.slice(e);u.push({name:n,raw:i,offset:t.u64()})}let d=Math.ceil(t.pos/o)*o;return{version:n,splitCount:s,arch:c,type:l,kvs:a,tensors:u,alignment:o,dataStart:d}},te=e=>h(void 0,null,function*(){let t=8388608;for(;;){t=Math.min(t,e.size);let n=new Uint8Array(yield e.slice(0,t).arrayBuffer());try{return D(n)}catch(n){if(!(n instanceof E)||t===e.size)throw n;t*=4}}}),ne=e=>h(void 0,null,function*(){let t=yield te(e);return{arch:t.arch,type:t.type,splitCount:t.splitCount,tensorNames:t.tensors.map(e=>e.name)}}),re=class{constructor(){m(this,`parts`,[]),m(this,`length`,0)}bytes(e){this.parts.push(e),this.length+=e.byteLength}num(e,t,n){let r=new Uint8Array(t);n(new DataView(r.buffer)),this.bytes(r)}u16(e){this.num(e,2,t=>t.setUint16(0,e,!0))}u32(e){this.num(e,4,t=>t.setUint32(0,e,!0))}i32(e){this.num(e,4,t=>t.setInt32(0,e,!0))}u64(e){this.num(e,8,t=>t.setBigUint64(0,BigInt(e),!0))}str(e){let t=new TextEncoder().encode(e);this.u64(t.byteLength),this.bytes(t)}finish(e){let t=Math.ceil(this.length/e)*e,n=new Uint8Array(t),r=0;for(let e of this.parts)n.set(e,r),r+=e.byteLength;return n}},ie=e=>h(void 0,null,function*(){let{maxFileSize:t,shardSize:n}=y;if(e.size<t)return[e];let r=yield te(e);if(r.splitCount>1)throw Error(`A shard of a split GGUF is bigger than 4GB, please split the model into smaller shards`);let{tensors:i,alignment:a,dataStart:o}=r,s=e.size-o,c=[],l=0;i.forEach((e,t)=>{let r=t+1<i.length?i[t+1].offset:s;if(r<e.offset||t===0&&e.offset!==0)throw Error(`GGUF tensors are not stored in order`);(c.length===0||r-l>n)&&(c.push([]),l=e.offset),c[c.length-1].push(e)});let u=r.kvs.find(e=>e.key===x),d=(e.name||`model`).replace(/\.gguf$/i,``),f=e=>String(e).padStart(5,`0`);return c.map((t,n)=>{let l=t[0].offset,p=n+1<c.length?c[n+1][0].offset:s,m=n===0?r.kvs.filter(e=>!e.key.startsWith(`split.`)):u?[u]:[],h=new re;h.u32(b),h.u32(r.version),h.u64(t.length),h.u64(m.length+3);for(let e of m)h.bytes(e.raw);h.str(S),h.u32(2),h.u16(n),h.str(C),h.u32(2),h.u16(c.length),h.str(w),h.u32(5),h.i32(i.length);for(let e of t)h.bytes(e.raw),h.u64(e.offset-l);let g=h.finish(a),_=e.slice(o+l,o+p);return new File([g,_],`${d}-${f(n+1)}-of-${f(c.length)}.gguf`)})}),ae=1,oe={erro_evt:{name:`erro_evt`,structName:`glue_msg_error`,className:`GlueMsgError`,fields:[{type:`str`,name:`message`,isNullable:!1}]},load_req:{name:`load_req`,structName:`glue_msg_load_req`,className:`GlueMsgLoadReq`,fields:[{type:`arr_str`,name:`model_paths`,isNullable:!1},{type:`str`,name:`mmproj_path`,isNullable:!0},{type:`bool`,name:`n_ctx_auto`,isNullable:!1},{type:`bool`,name:`use_mmap`,isNullable:!1},{type:`bool`,name:`use_mlock`,isNullable:!1},{type:`int`,name:`n_gpu_layers`,isNullable:!1},{type:`bool`,name:`token_embd_on_gpu`,isNullable:!0},{type:`int`,name:`rpc_mem_max`,isNullable:!0},{type:`int`,name:`n_ctx`,isNullable:!1},{type:`int`,name:`n_threads`,isNullable:!1},{type:`str`,name:`model_alias`,isNullable:!0},{type:`int`,name:`log_level`,isNullable:!0},{type:`bool`,name:`embeddings`,isNullable:!0},{type:`bool`,name:`offload_kqv`,isNullable:!0},{type:`int`,name:`n_batch`,isNullable:!0},{type:`int`,name:`n_ubatch`,isNullable:!0},{type:`int`,name:`n_parallel`,isNullable:!0},{type:`str`,name:`pooling_type`,isNullable:!0},{type:`str`,name:`rope_scaling_type`,isNullable:!0},{type:`float`,name:`rope_freq_base`,isNullable:!0},{type:`float`,name:`rope_freq_scale`,isNullable:!0},{type:`float`,name:`yarn_ext_factor`,isNullable:!0},{type:`float`,name:`yarn_attn_factor`,isNullable:!0},{type:`float`,name:`yarn_beta_fast`,isNullable:!0},{type:`float`,name:`yarn_beta_slow`,isNullable:!0},{type:`int`,name:`yarn_orig_ctx`,isNullable:!0},{type:`str`,name:`cache_type_k`,isNullable:!0},{type:`str`,name:`cache_type_v`,isNullable:!0},{type:`bool`,name:`kv_unified`,isNullable:!0},{type:`bool`,name:`flash_attn`,isNullable:!0},{type:`bool`,name:`swa_full`,isNullable:!0},{type:`int`,name:`n_ctx_checkpoints`,isNullable:!0},{type:`int`,name:`checkpoint_min_step`,isNullable:!0},{type:`str`,name:`chat_template`,isNullable:!0},{type:`bool`,name:`jinja`,isNullable:!0},{type:`arr_str`,name:`default_template_kwargs_keys`,isNullable:!0},{type:`arr_str`,name:`default_template_kwargs_vals`,isNullable:!0},{type:`bool`,name:`reasoning`,isNullable:!0},{type:`int`,name:`image_min_tokens`,isNullable:!0},{type:`int`,name:`image_max_tokens`,isNullable:!0},{type:`bool`,name:`warmup`,isNullable:!0},{type:`bool`,name:`no_kv_offload`,isNullable:!0},{type:`bool`,name:`mmproj_offload`,isNullable:!0},{type:`bool`,name:`cont_batching`,isNullable:!0},{type:`int`,name:`n_keep`,isNullable:!0},{type:`bool`,name:`ctx_shift`,isNullable:!0},{type:`bool`,name:`cache_idle_slots`,isNullable:!0},{type:`int`,name:`n_cache_reuse`,isNullable:!0},{type:`arr_str`,name:`lora_paths`,isNullable:!0},{type:`arr_float`,name:`lora_scales`,isNullable:!0},{type:`bool`,name:`lora_init_without_apply`,isNullable:!0},{type:`str`,name:`spec_draft_model`,isNullable:!0},{type:`int`,name:`spec_draft_ngl`,isNullable:!0},{type:`int`,name:`spec_draft_n_max`,isNullable:!0},{type:`int`,name:`spec_draft_n_min`,isNullable:!0},{type:`float`,name:`spec_draft_p_min`,isNullable:!0},{type:`int`,name:`spec_draft_threads`,isNullable:!0},{type:`int`,name:`spec_draft_threads_batch`,isNullable:!0},{type:`str`,name:`spec_type`,isNullable:!0},{type:`int`,name:`spec_ngram_simple_size_n`,isNullable:!0},{type:`int`,name:`spec_ngram_simple_size_m`,isNullable:!0},{type:`int`,name:`spec_ngram_simple_min_hits`,isNullable:!0},{type:`int`,name:`spec_ngram_mod_n_min`,isNullable:!0},{type:`int`,name:`spec_ngram_mod_n_max`,isNullable:!0},{type:`int`,name:`spec_ngram_mod_n_match`,isNullable:!0},{type:`arr_str`,name:`kv_overrides_keys`,isNullable:!0},{type:`arr_str`,name:`kv_overrides_vals`,isNullable:!0},{type:`int`,name:`reasoning_budget_tokens`,isNullable:!0},{type:`str`,name:`reasoning_budget_message`,isNullable:!0},{type:`str`,name:`reasoning_format`,isNullable:!0},{type:`bool`,name:`skip_chat_parsing`,isNullable:!0},{type:`bool`,name:`prefill_assistant`,isNullable:!0}]},load_res:{name:`load_res`,structName:`glue_msg_load_res`,className:`GlueMsgLoadRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`int`,name:`n_rpc_workers`,isNullable:!1},{type:`int`,name:`n_ctx`,isNullable:!1},{type:`int`,name:`n_batch`,isNullable:!1},{type:`int`,name:`n_ubatch`,isNullable:!1},{type:`int`,name:`n_vocab`,isNullable:!1},{type:`int`,name:`n_ctx_train`,isNullable:!1},{type:`int`,name:`n_embd`,isNullable:!1},{type:`int`,name:`n_layer`,isNullable:!1},{type:`arr_str`,name:`metadata_key`,isNullable:!1},{type:`arr_str`,name:`metadata_val`,isNullable:!1},{type:`int`,name:`token_bos`,isNullable:!1},{type:`int`,name:`token_eos`,isNullable:!1},{type:`int`,name:`token_eot`,isNullable:!1},{type:`arr_int`,name:`list_tokens_eog`,isNullable:!1},{type:`bool`,name:`add_bos_token`,isNullable:!1},{type:`bool`,name:`add_eos_token`,isNullable:!1},{type:`bool`,name:`has_encoder`,isNullable:!1},{type:`int`,name:`token_decoder_start`,isNullable:!1},{type:`str`,name:`media_marker`,isNullable:!1},{type:`bool`,name:`has_image_input`,isNullable:!1},{type:`bool`,name:`has_audio_input`,isNullable:!1},{type:`bool`,name:`has_video_input`,isNullable:!1},{type:`bool`,name:`has_audio_output`,isNullable:!1},{type:`bool`,name:`has_chat`,isNullable:!1},{type:`bool`,name:`has_audio_stream`,isNullable:!1},{type:`bool`,name:`has_live_asr`,isNullable:!1},{type:`bool`,name:`has_audio_duplex`,isNullable:!1},{type:`int`,name:`audio_input_rate`,isNullable:!1},{type:`int`,name:`audio_output_rate`,isNullable:!1},{type:`int`,name:`audio_output_channels`,isNullable:!1},{type:`arr_str`,name:`audio_voices`,isNullable:!1}]},cmpl_req:{name:`cmpl_req`,structName:`glue_msg_completion_req`,className:`GlueMsgCompletionReq`,fields:[{type:`bool`,name:`is_chat`,isNullable:!1},{type:`bool`,name:`is_asr`,isNullable:!1},{type:`str`,name:`data_json`,isNullable:!1},{type:`arr_raw`,name:`files`,isNullable:!1}]},cmpl_res:{name:`cmpl_res`,structName:`glue_msg_completion_res`,className:`GlueMsgCompletionRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},embd_req:{name:`embd_req`,structName:`glue_msg_embedding_req`,className:`GlueMsgEmbeddingReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1},{type:`arr_raw`,name:`files`,isNullable:!1}]},embd_res:{name:`embd_res`,structName:`glue_msg_embedding_res`,className:`GlueMsgEmbeddingRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},rrnk_req:{name:`rrnk_req`,structName:`glue_msg_rerank_req`,className:`GlueMsgRerankReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},rrnk_res:{name:`rrnk_res`,structName:`glue_msg_rerank_res`,className:`GlueMsgRerankRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},sys1_req:{name:`sys1_req`,structName:`glue_msg_systemone_req`,className:`GlueMsgSystemoneReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},sys1_res:{name:`sys1_res`,structName:`glue_msg_systemone_res`,className:`GlueMsgSystemoneRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},tts__req:{name:`tts__req`,structName:`glue_msg_tts_req`,className:`GlueMsgTtsReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1},{type:`arr_raw`,name:`files`,isNullable:!1}]},tts__res:{name:`tts__res`,structName:`glue_msg_tts_res`,className:`GlueMsgTtsRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},rtst_req:{name:`rtst_req`,structName:`glue_msg_realtime_start_req`,className:`GlueMsgRealtimeStartReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},rtst_res:{name:`rtst_res`,structName:`glue_msg_realtime_start_res`,className:`GlueMsgRealtimeStartRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`req_id`,isNullable:!1}]},rtsd_req:{name:`rtsd_req`,structName:`glue_msg_realtime_send_req`,className:`GlueMsgRealtimeSendReq`,fields:[{type:`int`,name:`req_id`,isNullable:!1},{type:`str`,name:`data_json`,isNullable:!1}]},rtsd_res:{name:`rtsd_res`,structName:`glue_msg_realtime_send_res`,className:`GlueMsgRealtimeSendRes`,fields:[{type:`bool`,name:`success`,isNullable:!1}]},gres_req:{name:`gres_req`,structName:`glue_msg_get_result_req`,className:`GlueMsgGetResultReq`,fields:[{type:`int`,name:`req_id`,isNullable:!1}]},gres_res:{name:`gres_res`,structName:`glue_msg_get_result_res`,className:`GlueMsgGetResultRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`bool`,name:`has_more`,isNullable:!1},{type:`bool`,name:`is_error`,isNullable:!1},{type:`str`,name:`data_json`,isNullable:!1},{type:`raw`,name:`data_raw`,isNullable:!1}]},cncl_req:{name:`cncl_req`,structName:`glue_msg_cancel_req`,className:`GlueMsgCancelReq`,fields:[{type:`int`,name:`req_id`,isNullable:!1}]},cncl_res:{name:`cncl_res`,structName:`glue_msg_cancel_res`,className:`GlueMsgCancelRes`,fields:[{type:`bool`,name:`success`,isNullable:!1}]},slsv_req:{name:`slsv_req`,structName:`glue_msg_slot_save_req`,className:`GlueMsgSlotSaveReq`,fields:[{type:`int`,name:`id_slot`,isNullable:!1}]},slsv_res:{name:`slsv_res`,structName:`glue_msg_slot_save_res`,className:`GlueMsgSlotSaveRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`n_tokens`,isNullable:!1},{type:`raw`,name:`data`,isNullable:!1}]},slrs_req:{name:`slrs_req`,structName:`glue_msg_slot_restore_req`,className:`GlueMsgSlotRestoreReq`,fields:[{type:`int`,name:`id_slot`,isNullable:!1},{type:`raw`,name:`data`,isNullable:!1}]},slrs_res:{name:`slrs_res`,structName:`glue_msg_slot_restore_res`,className:`GlueMsgSlotRestoreRes`,fields:[{type:`bool`,name:`success`,isNullable:!1},{type:`str`,name:`message`,isNullable:!1},{type:`int`,name:`n_tokens`,isNullable:!1}]},tokn_req:{name:`tokn_req`,structName:`glue_msg_tokenize_req`,className:`GlueMsgTokenizeReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},tokn_res:{name:`tokn_res`,structName:`glue_msg_tokenize_res`,className:`GlueMsgTokenizeRes`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},dtkn_req:{name:`dtkn_req`,structName:`glue_msg_detokenize_req`,className:`GlueMsgDetokenizeReq`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},dtkn_res:{name:`dtkn_res`,structName:`glue_msg_detokenize_res`,className:`GlueMsgDetokenizeRes`,fields:[{type:`str`,name:`data_json`,isNullable:!1}]},tbop_req:{name:`tbop_req`,structName:`glue_msg_test_backend_ops_req`,className:`GlueMsgTestBackendOpsReq`,fields:[{type:`arr_str`,name:`args`,isNullable:!1}]},tbop_res:{name:`tbop_res`,structName:`glue_msg_test_backend_ops_res`,className:`GlueMsgTestBackendOpsRes`,fields:[{type:`int`,name:`retcode`,isNullable:!1},{type:`bool`,name:`success`,isNullable:!1}]}},O=new Uint8Array([71,76,85,69]),k=0,se={str:4,int:2,float:3,bool:1,raw:5,arr_str:9,arr_int:7,arr_float:8,arr_bool:6,arr_raw:10,null:k};function ce(e){let t=0,n=new DataView(e.buffer),r=()=>{let e=n.getUint32(t,!0);return t+=4,e},i=()=>{let e=n.getInt32(t,!0);return t+=4,e},a=()=>{let e=n.getFloat32(t,!0);return t+=4,e},o=()=>r()!==0,s=n=>{let i=n??r(),a=new TextDecoder().decode(e.slice(t,t+i));return t+=i,a},c=()=>{let n=r(),i=e.slice(t,t+n);return t+=n,i},l=e=>{let t=r(),n=Array(t);for(let r=0;r<t;r++)n[r]=e();return n},u=()=>null,d=e=>{switch(e.type){case`str`:return s();case`int`:return i();case`float`:return a();case`bool`:return o();case`raw`:return c();case`arr_str`:return l(s);case`arr_int`:return l(i);case`arr_float`:return l(a);case`arr_bool`:return l(o);case`arr_raw`:return l(c);case`null`:return u()}},f=e[0]===O[0]&&e[1]===O[1]&&e[2]===O[2]&&e[3]===O[3];if(t+=4,!f)throw Error(`Invalid magic number`);if(r()!==ae)throw Error(`Invalid version number`);let p=s(8),m=oe[p];if(!m)throw Error(`Unknown message name: ${p}`);let h={_name:p};for(let e of m.fields){let t=r();if(t===k){if(!e.isNullable)throw Error(`${p}: Expect field ${e.name} to be non-nullable`);h[e.name]=null}else{if(t!==se[e.type])throw Error(`${p}: Expect field ${e.name} to have type ${e.type}`);h[e.name]=d(e)}}return h}function le(e){let t=oe[e._name];if(!t)throw Error(`Unknown message name: ${e._name}`);let n=[],r=e=>{let t=new ArrayBuffer(4);new DataView(t).setUint32(0,e,!0),n.push(new Uint8Array(t))},i=e=>{let t=new ArrayBuffer(4);new DataView(t).setInt32(0,e,!0),n.push(new Uint8Array(t))},a=e=>{let t=new ArrayBuffer(4);new DataView(t).setFloat32(0,e,!0),n.push(new Uint8Array(t))},o=e=>{r(+!!e)},s=e=>{let t=new TextEncoder().encode(e);r(t.byteLength),n.push(t)},c=e=>{r(e.byteLength),n.push(e)},l=(e,t)=>{r(e.length);for(let n of e)t(n)};n.push(O),r(ae);{let t=new TextEncoder().encode(e._name);n.push(t)}for(let n of t.fields){let t=e[n.name];if(!n.isNullable&&t==null)throw Error(`${e._name}: Expect field ${n.name} to be non-nullable`);if(t==null)r(k);else switch(r(se[n.type]),n.type){case`str`:s(t);break;case`int`:i(t);break;case`float`:a(t);break;case`bool`:o(t);break;case`raw`:c(t);break;case`arr_str`:l(t,s);break;case`arr_int`:l(t,i);break;case`arr_float`:l(t,a);break;case`arr_bool`:l(t,o);break;case`arr_raw`:l(t,c)}}let u=n.reduce((e,t)=>e+t.byteLength,0),d=new Uint8Array(u),f=0;for(let e of n)d.set(e,f),f+=e.byteLength;return d}new TextDecoder;var ue=/-(\d{5})-of-(\d{5})\.gguf(?:\?.*)?$/,de=e=>{let t=e.match(ue);return t?{baseURL:e.replace(ue,``),current:parseInt(t[1]),total:parseInt(t[2])}:{baseURL:e,current:1,total:1}},fe=e=>{e.every(e=>!!e.name)&&e.length>1&&e.sort((e,t)=>{let n=de(e.name),r=de(t.name);return n.current-r.current})},pe=e=>new Promise(t=>setTimeout(t,e)),me=e=>typeof document>`u`?new URL(e,self.location.href).href:new URL(e,document.baseURI).href,he=(e,t)=>Array(Math.max(t-String(e).length+1,0)).join(`0`)+e,A=e=>e.reduce((e,t)=>e+t,0),j=e=>!!e?.startsWith,ge=`mmproj.gguf`,_e=`draft.gguf`,ve=e=>h(void 0,null,function*(){let t;try{t=yield ne(e)}catch{return{role:`model`}}if(t.arch===`clip`)return{role:`mmproj`};if(t.type===`adapter`)return{role:`lora`};if(t.arch===`dflash`)return{role:`draft`,spec_type:`draft-dflash`};if(t.arch===`eagle3`)return{role:`draft`,spec_type:`draft-eagle3`};if(t.splitCount<=1){let e=new Set,n=new Set;for(let r of t.tensorNames){let t=r.match(/^blk\.(\d+)\.(nextn\.)?/);t&&(e.add(t[1]),t[2]&&n.add(t[1]))}if(n.size>0&&[...e].every(e=>n.has(e)))return{role:`draft`,spec_type:`draft-mtp`}}return{role:`model`}}),ye=(e,t,...n)=>h(void 0,[e,t,...n],function*(e,t,n=[]){let r=[],i=null,a=null,o=[...n],s=(e,t)=>{if(a)throw Error(`More than one speculative draft model is given`);a={blob:e,spec_type:t}};if(t){let e=yield ve(t);s(t,e.role===`draft`?e.spec_type:`draft-simple`)}for(let t of e){let e=yield ve(t);if(e.role===`mmproj`){if(i)throw Error(`More than one mmproj file is given`);i=t}else e.role===`lora`?o.push(t):e.role===`draft`?s(t,e.spec_type):r.push(t)}if(r.length===0)throw Error(`No model file is given`);r.length===1&&r.splice(0,1,...yield ie(r[0])),fe(r);let c=r.map((e,t)=>({blob:e,name:`model-${he(t+1,5)}-of-${he(r.length,5)}.gguf`})),l=i?{blob:i,name:ge}:null,u=a,d=u?{blob:u.blob,name:_e,spec_type:u.spec_type}:null,f=o.map((e,t)=>({blob:e,name:`lora-${t+1}.gguf`}));return{llm:c,mmproj:l,draft:d,loras:f,all:[...c,...l?[l]:[],...d?[{blob:d.blob,name:d.name}]:[],...f]}}),be=()=>(e=>h(void 0,null,function*(){try{return typeof MessageChannel<`u`&&new MessageChannel().port1.postMessage(new SharedArrayBuffer(1)),WebAssembly.validate(e)}catch{return!1}}))(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,5,4,1,3,1,1,10,11,1,9,0,65,0,254,16,2,0,26,11])),xe=()=>h(void 0,null,function*(){return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,10,8,1,6,0,6,64,25,11,11]))}),Se=()=>h(void 0,null,function*(){return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]))}),M=()=>!!WebAssembly.Suspending,Ce=()=>!!navigator.gpu,we=()=>WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,15,1,13,0,65,0,253,15,65,0,253,15,253,128,2,11])),Te=()=>h(void 0,null,function*(){if(!(yield xe()))throw Error(`WebAssembly runtime does not support exception handling`);if(!(yield Se()))throw Error(`WebAssembly runtime does not support SIMD`)}),N=()=>!!navigator.userAgent.match(/Firefox\/([0-9\.]+)(?:\s|$)/),Ee=/^.*\.gguf(?:\?.*)?$/,De=e=>Ee.test(e),Oe=()=>!!navigator.userAgent.match(/Version\/([0-9\._]+).*Mobile.*Safari.*/),ke=e=>{let t=URL.createObjectURL(j(e)?new Blob([e],{type:`text/javascript`}):e);return new Worker(t,{type:`module`})},Ae=e=>(...t)=>{let n=[],r,i;return n.push(new Promise((e,t)=>{r=e,i=t})),e(...t,(e,t,a)=>{a?i(a):(r([e,t]),n.push(new Promise((e,t)=>{r=e,i=t})))}),function(){return _(this,null,function*(){let e;for(let t=0,r=!1;!r;t++)[e,r]=yield new g(n[t]),delete n[t],e!==void 0&&(yield e)})}()},P=e=>M()||e,je=()=>!M()||!we(),Me=16,Ne={autoMinSize:0xa0000000,mainMemMax:3584},F=`b12637-0b51bb2`,Pe=`// Start the main llama.cpp
let wllamaMalloc;
let wllamaStart;
let wllamaAction;
let wllamaExit;
let wllamaDebug;
let wllamaRpcServe;

let Module = null;
let lastStack = '';
let isAborted = false;
let hasMultithread = false;

//////////////////////////////////////////////////////////////
// UTILS
//////////////////////////////////////////////////////////////

// send message back to main thread
const msg = (data, transfer) => postMessage(data, transfer);

// Convert CPP log into JS log
const cppLogToJSLog = (line) => {
  const matched = line.match(/@@(DEBUG|INFO|WARN|ERROR)@@(.*)/);
  return !!matched
    ? {
        level: (matched[1] === 'INFO' ? 'debug' : matched[1]).toLowerCase(),
        text: matched[2],
      }
    : { level: 'log', text: line };
};

const getHeapU8 = () => {
  const buffer = Module.wasmMemory.buffer;
  return new Uint8Array(buffer);
};

// Get module config that forwards stdout/err to main thread
const getWModuleConfig = (_argMainScriptBlob, wasmModule) => {
  var pathConfig = RUN_OPTIONS.pathConfig;
  var pthreadPoolSize = RUN_OPTIONS.nbThread;
  var argMainScriptBlob = _argMainScriptBlob;

  hasMultithread = pthreadPoolSize > 1;

  msg({
    verb: 'console.debug',
    args: [
      \`Multithread enabled: \${hasMultithread}, pthreadPoolSize: \${pthreadPoolSize}\`,
    ],
  });

  if (!pathConfig['wllama.wasm']) {
    throw new Error('"wllama.wasm" is missing in pathConfig');
  }
  return {
    noInitialRun: true,
    // wasm is compiled by main thread; onSuccess needs the module to share it with pthreads
    instantiateWasm: function (imports, onSuccess) {
      WebAssembly.instantiate(wasmModule, imports)
        .then((instance) => onSuccess(instance, wasmModule))
        .catch(handleError);
      return {};
    },
    print: function (text) {
      if (arguments.length > 1)
        text = Array.prototype.slice.call(arguments).join(' ');
      msg({ verb: 'console.log', args: [text] });
    },
    printErr: function (text) {
      if (arguments.length > 1)
        text = Array.prototype.slice.call(arguments).join(' ');
      if (text.startsWith('@@STACK@@')) {
        lastStack = text.slice('@@STACK@@'.length);
        return;
      }
      const logLine = cppLogToJSLog(text);
      msg({ verb: 'console.' + logLine.level, args: [logLine.text] });
    },
    locateFile: function (filename, basePath) {
      const p = pathConfig[filename];
      const truncate = (str) =>
        str.length > 128 ? \`\${str.substr(0, 128)}...\` : str;
      if (filename.match(/wllama\\.worker\\.js/)) {
        msg({
          verb: 'console.error',
          args: [
            '"wllama.worker.js" is removed from v2.2.1. Hint: make sure to clear browser\\'s cache.',
          ],
        });
      } else {
        msg({
          verb: 'console.debug',
          args: [\`Loading "\${filename}" from "\${truncate(p)}"\`],
        });
        return p;
      }
    },
    mainScriptUrlOrBlob: hasMultithread
      ? argMainScriptBlob
      : 'throw new Error("Multithreading is not enabled")',
    pthreadPoolSize: hasMultithread ? pthreadPoolSize : 0,
    wasmMemory: hasMultithread ? getWasmMemory() : null,
    onAbort: function (reason) {
      isAborted = true;
      rpcFailAll();
      // the reason can be an Error (for example a failed wasm instantiate)
      const message = reason?.message ?? String(reason);
      msg({ verb: 'signal.abort', args: ['abort', message, lastStack, null] });
    },
    onExit: function (code) {
      isAborted = true;
      const callstack = new Error().stack.toString();
      msg({
        verb: 'signal.abort',
        args: ['abort', 'exit(' + code + ')', callstack, null],
      });
    },
  };
};

// Get the memory to be used by wasm. (Only used in multi-thread mode)
// Because we have a weird OOM issue on iOS, we need to try some values
// See: https://github.com/emscripten-core/emscripten/issues/19144
//      https://github.com/godotengine/godot/issues/70621
const getWasmMemory = () => {
  let minBytes = 128 * 1024 * 1024;
  let maxBytes = 4096 * 1024 * 1024;
  let stepBytes = 128 * 1024 * 1024;
  while (maxBytes > minBytes) {
    try {
      const wasmMemory = new WebAssembly.Memory({
        initial: minBytes / 65536,
        maximum: maxBytes / 65536,
        shared: true,
      });
      return wasmMemory;
    } catch (e) {
      maxBytes -= stepBytes;
      continue; // retry
    }
  }
  throw new Error('Cannot allocate WebAssembly.Memory');
};

//////////////////////////////////////////////////////////////
// HEAPFS PATCH
//////////////////////////////////////////////////////////////

/**
 * By default, emscripten uses memfs. The way it works is by
 * allocating new Uint8Array in javascript heap. This is not good
 * because it requires files to be copied to wasm heap each time
 * a file is read.
 *
 * HeapFS is an alternative, which resolves this problem by
 * allocating space for file directly inside wasm heap. This
 * allows us to mmap without doing any copy.
 *
 * For llama.cpp, this is great because we use MAP_SHARED
 *
 * Ref: https://github.com/ngxson/wllama/pull/39
 * Ref: https://github.com/emscripten-core/emscripten/blob/main/src/library_memfs.js
 */

const fsNameToFile = {}; // map Name => File
const fsIdToFile = {}; // map ID => File
let currFileId = 0;

// Patch and redirect memfs calls to wllama
const patchHeapFS = () => {
  const m = Module;
  // save functions
  m.MEMFS.stream_ops._read = m.MEMFS.stream_ops.read;
  m.MEMFS.stream_ops._write = m.MEMFS.stream_ops.write;
  m.MEMFS.stream_ops._llseek = m.MEMFS.stream_ops.llseek;
  m.MEMFS.stream_ops._allocate = m.MEMFS.stream_ops.allocate;
  m.MEMFS.stream_ops._mmap = m.MEMFS.stream_ops.mmap;
  m.MEMFS.stream_ops._msync = m.MEMFS.stream_ops.msync;

  const patchStream = (stream) => {
    const name = stream.node.name;
    if (fsNameToFile[name]) {
      const f = fsNameToFile[name];
      const ptr = Number(f.ptr);
      stream.node.contents = getHeapU8().subarray(ptr, ptr + f.size);
      stream.node.usedBytes = f.size;
    }
  };

  // replace "read" functions
  m.MEMFS.stream_ops.read = function (
    stream,
    buffer,
    offset,
    length,
    position
  ) {
    patchStream(stream);
    return m.MEMFS.stream_ops._read(stream, buffer, offset, length, position);
  };
  m.MEMFS.ops_table.file.stream.read = m.MEMFS.stream_ops.read;

  // replace "llseek" functions
  m.MEMFS.stream_ops.llseek = function (stream, offset, whence) {
    patchStream(stream);
    return m.MEMFS.stream_ops._llseek(stream, offset, whence);
  };
  m.MEMFS.ops_table.file.stream.llseek = m.MEMFS.stream_ops.llseek;

  // replace "mmap" functions
  m.MEMFS.stream_ops.mmap = function (stream, length, position, prot, flags) {
    patchStream(stream);
    const name = stream.node.name;
    if (fsNameToFile[name]) {
      const f = fsNameToFile[name];
      const mmapPtr = f.ptr + position;
      return {
        ptr: mmapPtr,
        allocated: false,
      };
    } else {
      return m.MEMFS.stream_ops._mmap(stream, length, position, prot, flags);
    }
  };
  m.MEMFS.ops_table.file.stream.mmap = m.MEMFS.stream_ops.mmap;

  // mount FS
  m.FS.mkdir('/models');
  m.FS.mount(m.MEMFS, { root: '.' }, '/models');
};

// Allocate a new file in wllama heapfs, returns file ID
const heapfsAlloc = (name, size, allocBuffer) => {
  if (size < 1) {
    throw new Error('File size must be bigger than 0');
  }
  const m = Module;
  // >>> 0: a wasm32 pointer above 2GB arrives as a negative number
  const ptr = allocBuffer ? m.mmapAlloc(size) >>> 0 : 0;
  const file = {
    ptr: ptr,
    size: size,
    id: currFileId++,
  };
  fsIdToFile[file.id] = file;
  fsNameToFile[name] = file;
  return file.id;
};

// Add new file to wllama heapfs, return number of written bytes
const heapfsWrite = (id, buffer, offset) => {
  if (fsIdToFile[id]) {
    const { ptr, size } = fsIdToFile[id];
    const afterWriteByte = offset + buffer.byteLength;
    if (afterWriteByte > size) {
      throw new Error(
        \`File ID \${id} write out of bound, afterWriteByte = \${afterWriteByte} while size = \${size}\`
      );
    }
    getHeapU8().set(buffer, Number(ptr) + offset);
    return buffer.byteLength;
  } else {
    throw new Error(\`File ID \${id} not found in heapfs\`);
  }
};

//////////////////////////////////////////////////////////////
// ASYNC FILE READ
//////////////////////////////////////////////////////////////

let isAwaitReading = false;
let pendingReadPromise = null;
let pendingReadResolve = null;
let pendingReadReject = null;

const _stripModelsPrefix = (path) => path.replace(/^\\/?models\\//, '');

// reads are split in chunks of READ_CHUNK at most (postMessage cannot send an ArrayBuffer bigger than 2GB).
// Each chunk is a new ArrayBuffer, garbage once copied to the heap: small chunks keep that garbage small while loading.
// llama.cpp uploads the weights to the GPU and to rpc workers in reads of 1MB, one round trip to the main thread each,
// so sequential reads get a read-ahead that grows (8 times the read, then 4 times more each time) up to READ_CHUNK; other reads (small tensors, the loader jumps between them) get only what they ask for
const READ_CHUNK = 32 * 1024 * 1024;
let readAhead = null; // { name, offset, bytes }: the rest of the last chunk
let seqName = null; // the next sequential read is name at seqNext
let seqNext = -1;
let seqWindow = 0;

// Files of the OPFS cache are read with a sync access handle, straight into the heap: no Blob, no round trip to the main thread
// (12-25x faster on Android). It is opened when needed and closed after each wasm call, so the cache can change the file in between
const opfsFiles = {}; // name -> { path (in OPFS), size, access, failed }

// returns the number of bytes read, or -1 to read the Blob instead
const opfsRead = async (name, offset, req_size, out_ptr) => {
  const f = opfsFiles[name];
  if (!f || f.failed) return -1;
  try {
    if (!f.access) {
      let dir = await navigator.storage.getDirectory();
      for (const d of f.path.slice(0, -1))
        dir = await dir.getDirectoryHandle(d);
      const handle = await dir.getFileHandle(f.path[f.path.length - 1]);
      f.access = await handle.createSyncAccessHandle({ mode: 'read-only' });
      if (f.access.getSize() !== f.size) {
        throw new Error('the file in the cache changed');
      }
      if (!f.used) {
        f.used = true;
        msg({
          verb: 'console.debug',
          args: [\`Reading \${name} with an OPFS sync access handle\`],
        });
      }
    }
    return f.access.read(getHeapU8().subarray(out_ptr, out_ptr + req_size), {
      at: offset,
    });
  } catch (err) {
    // for example: another tab has the file open, or the browser does not have sync access handles
    f.failed = true;
    msg({
      verb: 'console.warn',
      args: [
        \`Cannot read \${name} with an OPFS sync access handle, reading the Blob instead: \${err}\`,
      ],
    });
    return -1;
  }
};

const opfsCloseAll = () => {
  for (const f of Object.values(opfsFiles)) {
    if (f.access) {
      try {
        f.access.close();
      } catch {}
      f.access = null;
    }
  }
};

// Called from EM_ASYNC_JS stub in cpp/wllama-patch.cpp (path is already a JS string)
const _wllama_js_file_read = async (path, offset, req_size, out_ptr) => {
  const name = _stripModelsPrefix(path);
  const n = await opfsRead(name, offset, req_size, out_ptr);
  if (n >= 0) return n;
  let total = 0;
  while (total < req_size) {
    const pos = offset + total;
    const left = req_size - total;
    const ra = readAhead;
    if (
      ra &&
      ra.name === name &&
      pos >= ra.offset &&
      pos < ra.offset + ra.bytes.length
    ) {
      const start = pos - ra.offset;
      const n = Math.min(left, ra.bytes.length - start);
      getHeapU8().set(ra.bytes.subarray(start, start + n), out_ptr + total);
      total += n;
      seqName = name;
      seqNext = pos + n;
      continue;
    }
    const sequential = name === seqName && pos === seqNext;
    seqWindow = sequential ? Math.max(seqWindow * 4, left * 8) : 0;
    const size = Math.min(READ_CHUNK, Math.max(left, seqWindow));
    const bytes = await readFileBytes(name, pos, size);
    const n = Math.min(left, bytes.length);
    getHeapU8().set(bytes.subarray(0, n), out_ptr + total);
    total += n;
    readAhead = bytes.length > n ? { name, offset: pos, bytes } : null;
    seqName = name;
    seqNext = pos + n;
    if (n < left && bytes.length < size) break; // end of file
  }
  return total;
};

const readFileBytes = async (name, offset, req_size) => {
  pendingReadPromise = new Promise((res, rej) => {
    pendingReadResolve = res;
    pendingReadReject = rej;
  });
  isAwaitReading = true;

  postMessage({ verb: 'fs.read_req', args: [name, offset, req_size] });

  let data;
  try {
    data = await pendingReadPromise;
  } finally {
    isAwaitReading = false;
    pendingReadPromise = null; // do not keep the read buffer alive
    pendingReadResolve = null;
    pendingReadReject = null;
  }
  return new Uint8Array(data);
};

//////////////////////////////////////////////////////////////
// MAIN CODE
//////////////////////////////////////////////////////////////

const callWrapper = (name, ret, args, isAsync) => {
  const fn = Module.cwrap(
    name,
    ret,
    args,
    isAsync ? { async: true } : undefined
  );
  return async (action, req) => {
    // console.log(\`Calling \${name} with action:\`, action, 'and req:', req);
    let result;
    try {
      if (args.length === 2) {
        result = isAsync ? await fn(action, req) : fn(action, req);
      } else {
        result = fn();
      }
    } catch (ex) {
      console.error(ex);
      throw ex;
    }
    return result;
  };
};

// re-entering the wasm while a call is suspended (JSPI / asyncify) corrupts its state, so only one call runs at a time and the rest wait in the queue
let wasmCallBusy = false;
const wasmCallQueue = [];

const runWasmCall = async (callbackId, fn) => {
  if (isAborted) {
    // the wasm is dead, fail fast instead of calling into it
    msg({ callbackId, err: 'wllama has crashed, please reload the module' });
    return;
  }
  if (wasmCallBusy) {
    wasmCallQueue.push({ callbackId, fn });
    return;
  }
  wasmCallBusy = true;
  try {
    await fn();
  } finally {
    opfsCloseAll();
    wasmCallBusy = false;
    if (isAborted) {
      // do not touch the wasm again after it aborted; the main thread already rejected the queued tasks
      wasmCallQueue.length = 0;
    } else {
      const next = wasmCallQueue.shift();
      if (next) runWasmCall(next.callbackId, next.fn);
    }
  }
};

const runAction = async (data) => {
  const { args, callbackId } = data;
  const argAction = args[0];
  const argEncodedMsg = args[1];
  try {
    // >>> 0: a wasm32 pointer above 2GB arrives as a negative number
    const inputPtr = (await wllamaMalloc(argEncodedMsg.byteLength, 0)) >>> 0;
    // copy data to wasm heap
    const inputBuffer = new Uint8Array(
      getHeapU8().buffer,
      Number(inputPtr),
      argEncodedMsg.byteLength
    );
    inputBuffer.set(argEncodedMsg, 0);
    const outputPtr = (await wllamaAction(argAction, inputPtr)) >>> 0;
    if (!Number(outputPtr)) {
      msg({
        callbackId,
        err: \`Action "\${argAction}" failed, see the native log\`,
      });
      return;
    }
    // length of output buffer is written at the first 4 bytes of input buffer
    const outputLen = new Uint32Array(
      getHeapU8().buffer,
      Number(inputPtr),
      1
    )[0];
    // copy the output buffer to JS heap
    const outputBuffer = new Uint8Array(outputLen);
    const outputSrcView = new Uint8Array(
      getHeapU8().buffer,
      Number(outputPtr),
      outputLen
    );
    outputBuffer.set(outputSrcView, 0); // copy it
    msg({ callbackId, result: outputBuffer }, [outputBuffer.buffer]);
  } catch (err) {
    handleError(err);
  }
};

function handleError(err) {
  // If WASM already aborted, onAbort already sent signal.abort; skip to avoid
  // re-reporting the resulting WebAssembly.RuntimeError as a JS exception.
  if (isAborted) return;

  const message = err ? err.message || String(err) : 'Unknown error';
  const stack = err ? err.stack || String(err) : '';
  msg({
    verb: 'signal.abort',
    args: ['exception', message, stack, err],
  });
}

onmessage = async (e) => {
  if (!e.data) return;
  const { verb, args, callbackId } = e.data;

  // fs.read_res arrives while wasm is JSPI-suspended; resolve the pending promise.
  if (verb === 'fs.read_res') {
    if (pendingReadResolve) {
      pendingReadResolve(args[0]);
    }
    return;
  }

  // Guard: while awaiting a file read, reject any other incoming task.
  if (isAwaitReading) {
    if (callbackId) {
      msg({
        callbackId,
        err: 'Worker is suspended waiting for file data (JSPI)',
      });
    }
    return;
  }

  if (!callbackId) {
    msg({ verb: 'console.error', args: ['callbackId is required', e.data] });
    return;
  }

  if (verb === 'module.init') {
    const argMainScriptBlob = args[0];
    const argUseAsyncFile = args[1];
    const argWasmModule = args[2];
    const argRpc = args[3]; // { env, channels } of the rpc workers
    try {
      Module = getWModuleConfig(argMainScriptBlob, argWasmModule);
      if (argRpc) {
        rpcSetChannels(argRpc.channels);
        // ggml-rpc does its I/O in a thread per server: send the channels to the pthread workers, and add one thread per server (the exception to the pool size rule, see README-dev.md)
        const BaseWorker = self.Worker;
        self.Worker = class extends BaseWorker {
          constructor(...a) {
            super(...a);
            this.postMessage({ cmd: 'wllamaRpc', channels: argRpc.channels });
          }
        };
        if (Module.pthreadPoolSize) {
          Module.pthreadPoolSize += argRpc.channels.length;
        }
      }
      Module.preRun = () => {
        if (argUseAsyncFile) {
          Module.ENV['USE_ASYNC_FILE'] = '1';
        }
        Object.assign(Module.ENV, argRpc?.env ?? {});
      };
      Module.onRuntimeInitialized = () => {
        // async call once module is ready
        // init FS
        patchHeapFS();
        // init cwrap
        const pointer = 'number';
        // TODO: note sure why emscripten cannot bind if there is only 1 argument
        wllamaMalloc = callWrapper('wllama_malloc', pointer, [
          'number',
          pointer,
        ]);
        wllamaStart = callWrapper('wllama_start', 'string', [], true);
        wllamaAction = callWrapper(
          'wllama_action',
          pointer,
          ['string', pointer],
          true
        );
        wllamaExit = callWrapper('wllama_exit', 'string', []);
        wllamaDebug = callWrapper('wllama_debug', 'string', []);
        wllamaRpcServe = Module.cwrap(
          'wllama_rpc_serve',
          null,
          ['number', 'number'],
          { async: true }
        );
        msg({ callbackId, result: null });
      };
      wModuleInit();
    } catch (err) {
      handleError(err);
    }
    return;
  }

  if (verb === 'fs.alloc') {
    const argFilename = args[0];
    const argSize = args[1];
    const argAllocBuffer = args[2];
    if (args[3]) {
      opfsFiles[argFilename] = {
        path: args[3],
        size: argSize,
        access: null,
        failed: false,
      };
    }
    try {
      // create blank file
      const emptyBuffer = new ArrayBuffer(0);
      Module['FS_createDataFile'](
        '/models',
        argFilename,
        emptyBuffer,
        true,
        true,
        true
      );
      // alloc data on heap
      const fileId = heapfsAlloc(argFilename, argSize, argAllocBuffer);
      msg({ callbackId, result: { fileId } });
    } catch (err) {
      handleError(err);
    }
    return;
  }

  if (verb === 'fs.write') {
    const argFileId = args[0];
    const argBuffer = args[1];
    const argOffset = args[2];
    try {
      const writtenBytes = heapfsWrite(argFileId, argBuffer, argOffset);
      msg({ callbackId, result: { writtenBytes } });
    } catch (err) {
      handleError(err);
    }
    return;
  }

  // rpc worker: serve the CPU backend to the main wasm, this call never returns
  if (verb === 'rpc.serve') {
    const [port, nThreads] = args;
    msg({ callbackId, result: null });
    wllamaRpcServe(port, nThreads).catch((err) => {
      rpcFailAll();
      handleError(err);
    });
    return;
  }

  if (verb === 'wllama.start') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaStart();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }

  if (verb === 'wllama.action') {
    await runWasmCall(callbackId, () => runAction(e.data));
    return;
  }

  if (verb === 'wllama.exit') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaExit();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }

  if (verb === 'wllama.debug') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaDebug();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }
};
`,Fe=`let accessHandle;
let fileHandler;
let writePos = 0;
let abortController = new AbortController();

// keep the first \`offset\` bytes, the next writes go after them
async function openFile(filename, offset = 0) {
  const opfsRoot = await navigator.storage.getDirectory();
  const cacheDir = await opfsRoot.getDirectoryHandle('cache', { create: true });
  fileHandler = await cacheDir.getFileHandle(filename, { create: true });
  accessHandle = await fileHandler.createSyncAccessHandle();
  accessHandle.truncate(offset);
  writePos = offset;
}

async function writeFile(buf) {
  await writeFileAt(buf, writePos);
  writePos += buf.byteLength;
}

async function writeFileAt(buf, pos) {
  let n;
  try {
    n = accessHandle.write(buf, { at: pos });
  } catch (e) {
    // iOS Safari can close the handle in the middle of a download, open a new one and try once more
    if (e?.name !== 'InvalidStateError') throw e;
    accessHandle = await fileHandler.createSyncAccessHandle();
    n = accessHandle.write(buf, { at: pos });
  }
  // Chrome stops a file at 2000MB in an incognito window, the write returns a wrong count instead of throwing
  if (n !== buf.byteLength) {
    throw new DOMException(
      \`Cannot write past \${pos} bytes, the storage is full\`,
      'QuotaExceededError'
    );
  }
}

async function closeFile() {
  accessHandle.flush();
  accessHandle.close();
}

async function writeTextFile(filename, str) {
  await openFile(filename);
  await writeFile(new TextEncoder().encode(str));
  await closeFile();
}

const throttled = (func, delay) => {
  let lastRun = 0;
  return (...args) => {
    const now = Date.now();
    if (now - lastRun > delay) {
      lastRun = now;
      func.apply(null, args);
    }
  };
};

const assertNonNull = (val) => {
  if (val === null || val === undefined) {
    throw new Error('OPFS Worker: Assertion failed');
  }
};

// respond to main thread
const resOK = () => postMessage({ ok: true });
const resProgress = (loaded, total) =>
  postMessage({ progress: { loaded, total } });
const resErr = (err) => postMessage({ err });

onmessage = async (e) => {
  try {
    if (!e.data) return;

    /**
     * @param {Object} e.data
     *
     * Fine-control FS actions:
     * - { action: 'open', filename: 'string', offset: number }
     * - { action: 'write', buf: ArrayBuffer }
     * - { action: 'close' }
     *
     * Simple write API:
     * - { action: 'write-simple', filename: 'string', buf: ArrayBuffer }
     *
     * Download API:
     * - { action: 'download', url: 'string', filename: 'string', options: Object, metadataFileName: 'string' }
     * - { action: 'download-abort' }
     */
    const {
      action,
      filename,
      buf,
      url,
      options,
      metadataFileName,
      metadataAdditional,
    } = e.data;

    if (action === 'open') {
      assertNonNull(filename);
      await openFile(filename, e.data.offset ?? 0);
      return resOK();
    } else if (action === 'write') {
      assertNonNull(buf);
      await writeFile(buf);
      return resOK();
    } else if (action === 'write-at') {
      assertNonNull(buf);
      await writeFileAt(buf, e.data.pos);
      return resOK();
    } else if (action === 'close') {
      await closeFile();
      return resOK();
    } else if (action === 'write-simple') {
      assertNonNull(filename);
      assertNonNull(buf);
      await openFile(filename);
      await writeFile(buf);
      await closeFile();
      return resOK();
    } else if (action === 'download') {
      assertNonNull(url);
      assertNonNull(filename);
      assertNonNull(metadataFileName);
      assertNonNull(options);
      assertNonNull(options.aborted);
      abortController = new AbortController();
      if (options.aborted) abortController.abort();
      const response = await fetch(url, {
        ...options,
        signal: abortController.signal,
      });
      const contentLength = response.headers.get('content-length');
      const etag = (response.headers.get('etag') || '').replace(
        /[^A-Za-z0-9]/g,
        ''
      );
      const total = parseInt(contentLength, 10);
      const reader = response.body.getReader();
      await openFile(filename);
      let loaded = 0;
      const throttledProgress = throttled(resProgress, 100);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        loaded += value.byteLength;
        await writeFile(value);
        throttledProgress(loaded, total);
      }
      resProgress(total, total); // 100% done
      await closeFile();
      // make sure this is in-sync with CacheEntryMetadata
      await writeTextFile(
        metadataFileName,
        JSON.stringify({
          originalURL: url,
          originalSize: total,
          etag,
          ...metadataAdditional,
        })
      );
      return resOK();
    } else if (action === 'download-abort') {
      if (abortController) {
        abortController.abort();
      }
      return;
    }

    throw new Error('OPFS Worker: Invalid action', e.data);
  } catch (err) {
    return resErr(err);
  }
};
`,Ie=`// Firefox resolves WebGPU promises (onSubmittedWorkDone, mapAsync) only on a 100 ms timer: https://bugzilla.mozilla.org/show_bug.cgi?id=1870699
// A read back of a WebGPU canvas makes Firefox poll the device at once, and the poll also resolves our pending promises.
// So after each wait starts, we draw a 1x1 WebGPU canvas into a 2D canvas. See "Patches" in README-dev.md
(() => {
  if (
    typeof GPUAdapter === 'undefined' ||
    !/Firefox\\//.test(navigator.userAgent)
  ) {
    return;
  }

  let device = null;
  let gpuCanvas = null;
  let gpuCtx = null;
  let ctx2d = null;

  const requestDevice = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...args) {
    device = await requestDevice.apply(this, args);
    return device;
  };

  const poll = () => {
    if (!device) {
      return;
    }
    try {
      if (!gpuCanvas) {
        gpuCanvas = new OffscreenCanvas(1, 1);
        gpuCtx = gpuCanvas.getContext('webgpu');
        gpuCtx.configure({
          device,
          format: navigator.gpu.getPreferredCanvasFormat(),
          alphaMode: 'opaque',
        });
        ctx2d = new OffscreenCanvas(1, 1).getContext('2d');
      }
      // without new work on the canvas, Firefox gives the last frame and does not poll
      const encoder = device.createCommandEncoder();
      encoder
        .beginRenderPass({
          colorAttachments: [
            {
              view: gpuCtx.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
            },
          ],
        })
        .end();
      device.queue.submit([encoder.finish()]);
      ctx2d.drawImage(gpuCanvas, 0, 0);
    } catch (e) {
      // stop polling, the waits use the 100 ms timer again
      console.warn('wllama: WebGPU poll patch disabled:', e);
      device = null;
    }
  };

  const onSubmittedWorkDone = GPUQueue.prototype.onSubmittedWorkDone;
  GPUQueue.prototype.onSubmittedWorkDone = function (...args) {
    const promise = onSubmittedWorkDone.apply(this, args);
    poll();
    return promise;
  };

  const mapAsync = GPUBuffer.prototype.mapAsync;
  GPUBuffer.prototype.mapAsync = function (...args) {
    const promise = mapAsync.apply(this, args);
    poll();
    return promise;
  };
})();
`,Le=`// transport for ggml-rpc between wasm instances, see cpp/wllama-rpc-transport.cpp
// this code runs in the main worker and in the pthread workers: on the client, ggml-rpc does its I/O in its own thread

// a channel links the client wasm to one server wasm, see cpp/wllama-rpc-transport.cpp
// int32 header: connection id, closed connection id, head and tail of the client->server and server->client rings,
// accepted connection id, and a flag set when the server is gone
const RPC_CONN = 0;
const RPC_CLOSED = 1;
const RPC_RING_IDX = [2, 3, 4, 5];
const RPC_ACCEPTED = 6;
const RPC_FAILED = 7;
const RPC_HEADER_BYTES = 64;
const RPC_WAIT_MS = 100;
const rpcChannels = {}; // port -> channel

// main worker: Module.wasmMemory; pthread worker: the emscripten global wasmMemory
const rpcHeapU8 = () =>
  new Uint8Array(
    (typeof wasmMemory !== 'undefined' ? wasmMemory : Module.wasmMemory).buffer
  );

const rpcSetChannels = (channels) => {
  for (const { port, sab, role } of channels) {
    const cap = (sab.byteLength - RPC_HEADER_BYTES) / 2; // power of 2
    const c2s = {
      head: 2,
      tail: 3,
      data: new Uint8Array(sab, RPC_HEADER_BYTES, cap),
    };
    const s2c = {
      head: 4,
      tail: 5,
      data: new Uint8Array(sab, RPC_HEADER_BYTES + cap, cap),
    };
    rpcChannels[port] = {
      hdr: new Int32Array(sab, 0, RPC_HEADER_BYTES / 4),
      cap,
      tx: role === 'client' ? c2s : s2c,
      rx: role === 'client' ? s2c : c2s,
      served: 0,
    };
  }
};

const rpcIsOpen = (ch, conn) =>
  Atomics.load(ch.hdr, RPC_CONN) === conn &&
  Atomics.load(ch.hdr, RPC_CLOSED) !== conn &&
  Atomics.load(ch.hdr, RPC_FAILED) === 0;

const rpcWakeAll = (hdr) => {
  for (const i of [RPC_CONN, ...RPC_RING_IDX, RPC_ACCEPTED]) {
    Atomics.notify(hdr, i);
  }
};

const _wllama_rpc_has = (port) => (rpcChannels[port] ? 1 : 0);

// server: wait for the next connection from the client
// the previous connection is done here, so the rings are reset here and not by the client:
// otherwise the server could still read the new connection's data for the previous one
const _wllama_rpc_accept = (port) => {
  const ch = rpcChannels[port];
  if (!ch) return 0;
  while (true) {
    const conn = Atomics.load(ch.hdr, RPC_CONN);
    if (conn > ch.served) {
      ch.served = conn;
      for (const i of RPC_RING_IDX) Atomics.store(ch.hdr, i, 0);
      Atomics.store(ch.hdr, RPC_ACCEPTED, conn);
      Atomics.notify(ch.hdr, RPC_ACCEPTED);
      return conn;
    }
    Atomics.wait(ch.hdr, RPC_CONN, conn, RPC_WAIT_MS);
  }
};

// client: start a new connection, and wait for the server to accept it (it resets the rings)
const _wllama_rpc_connect = (port) => {
  const ch = rpcChannels[port];
  if (!ch) return 0;
  const conn = Atomics.add(ch.hdr, RPC_CONN, 1) + 1;
  // the server can be waiting for data of the previous connection
  rpcWakeAll(ch.hdr);
  while (true) {
    if (Atomics.load(ch.hdr, RPC_FAILED) !== 0) return 0;
    const accepted = Atomics.load(ch.hdr, RPC_ACCEPTED);
    // a newer connection was accepted: this one is already closed
    if (accepted >= conn) return accepted === conn ? conn : 0;
    Atomics.wait(ch.hdr, RPC_ACCEPTED, accepted, RPC_WAIT_MS);
  }
};

// head and tail count bytes and wrap at 2^31, (head - tail) | 0 is still the used size
const _wllama_rpc_send = (port, conn, ptr, size) => {
  const ch = rpcChannels[port];
  const { hdr, cap, tx } = ch;
  let done = 0;
  while (done < size) {
    if (!rpcIsOpen(ch, conn)) return 0;
    const head = Atomics.load(hdr, tx.head);
    const tail = Atomics.load(hdr, tx.tail);
    const free = cap - ((head - tail) | 0);
    if (free === 0) {
      Atomics.wait(hdr, tx.tail, tail, RPC_WAIT_MS);
      continue;
    }
    const pos = head & (cap - 1);
    const n = Math.min(free, size - done, cap - pos);
    tx.data.set(rpcHeapU8().subarray(ptr + done, ptr + done + n), pos);
    Atomics.store(hdr, tx.head, (head + n) | 0);
    Atomics.notify(hdr, tx.head);
    done += n;
  }
  return 1;
};

const _wllama_rpc_recv = (port, conn, ptr, size) => {
  const ch = rpcChannels[port];
  const { hdr, cap, rx } = ch;
  let done = 0;
  while (done < size) {
    const head = Atomics.load(hdr, rx.head);
    const tail = Atomics.load(hdr, rx.tail);
    const used = (head - tail) | 0;
    if (used === 0) {
      if (!rpcIsOpen(ch, conn)) return 0;
      Atomics.wait(hdr, rx.head, head, RPC_WAIT_MS);
      continue;
    }
    const pos = tail & (cap - 1);
    const n = Math.min(used, size - done, cap - pos);
    rpcHeapU8().set(rx.data.subarray(pos, pos + n), ptr + done);
    Atomics.store(hdr, rx.tail, (tail + n) | 0);
    Atomics.notify(hdr, rx.tail);
    done += n;
  }
  return 1;
};

const _wllama_rpc_close = (port, conn) => {
  const ch = rpcChannels[port];
  if (!ch) return;
  Atomics.store(ch.hdr, RPC_CLOSED, conn);
  rpcWakeAll(ch.hdr);
};

// server: the wasm failed, so the client fails its pending and next calls instead of waiting forever
const rpcFailAll = () => {
  for (const ch of Object.values(rpcChannels)) {
    Atomics.store(ch.hdr, RPC_FAILED, 1);
    rpcWakeAll(ch.hdr);
  }
};

// pthread workers get the channels as their first message, see the Worker wrapper in llama-cpp.js
self.addEventListener('message', (e) => {
  if (e.data?.cmd === 'wllamaRpc') {
    rpcSetChannels(e.data.channels);
    e.stopImmediatePropagation();
  }
});
`,Re=new WeakMap,ze=e=>Re.get(e),Be=class{isSupported(){return typeof navigator<`u`&&`storage`in navigator&&!!navigator.storage?.getDirectory}read(e){return h(this,null,function*(){try{let t=yield(yield(yield I()).getFileHandle(e)).getFile();return Re.set(t,[Ve,e]),t}catch{return null}})}write(e,t,n,r=0){return h(this,null,function*(){let n=yield He(e,r),i=t.getReader();try{for(;;){let{done:e,value:t}=yield i.read();if(e)break;yield n.write(t)}}finally{yield n.close()}})}canWriteAt(){return!0}openWriter(e,t){return h(this,null,function*(){let n=yield He(e,t),r=Promise.resolve(),i=e=>r=r.then(e,e);return{write:(e,t)=>i(()=>n.writeAt(e,t)),close:()=>i(()=>n.close())}})}getSize(e){return h(this,null,function*(){try{return(yield(yield(yield I()).getFileHandle(e)).getFile()).size}catch{return-1}})}list(){return h(this,null,function*(){let e=yield I(),t=[];try{for(var n=v(e.entries()),r,i,a;r=!(i=yield n.next()).done;r=!1){let[e,n]=i.value;if(n.kind===`file`){let r=yield n.getFile();t.push({key:e,size:r.size})}}}catch(e){a=[e]}finally{try{r&&(i=n.return)&&(yield i.call(n))}finally{if(a)throw a[0]}}return t})}delete(e){return h(this,null,function*(){try{yield(yield I()).removeEntry(e)}catch(e){if(e?.name!==`NotFoundError`)throw e}})}},Ve=`cache`;function I(){return h(this,null,function*(){return(yield navigator.storage.getDirectory()).getDirectoryHandle(Ve,{create:!0})})}function He(e,t){return h(this,null,function*(){let n=ke(Fe),r,i;n.onmessage=e=>{e.data.ok?r(null):e.data.err&&i(e.data.err)},n.onerror=e=>i?.(e.message??e);let a=e=>new Promise((t,a)=>{r=t,i=a,n.postMessage(e,Oe()?void 0:{transfer:`buf`in e&&e.buf?[e.buf.buffer]:[]})});return yield a({action:`open`,filename:e,offset:t}),{write:e=>a({action:`write`,buf:e}),writeAt:(e,t)=>a({action:`write-at`,buf:t,pos:e}),close:()=>h(this,null,function*(){yield a({action:`close`}),n.terminate()})}})}var Ue=`fs.read_req`,We=`wllama_js`,Ge=`
if (!WebAssembly.Suspending) {
  // JSPI not available - stubs that keep the import/export tables valid.
  // Suspending wraps imports: identity is fine since async imports won't be called.
  WebAssembly.Suspending = function (fn) {
    // console.log(fn.toString());
    return fn;
  };
  // promising wraps exports: must return a Promise so ccall's ret.then() works.
  WebAssembly.promising = function (fn) {
    return function (...args) {
      try {
        return Promise.resolve(fn(...args));
      } catch (e) {
        return Promise.reject(e);
      }
    };
  };
}
`,L=class{constructor(e,t,n,r){m(this,`resources`),m(this,`logger`),m(this,`suppressNativeLog`),m(this,`taskQueue`,[]),m(this,`taskId`,1),m(this,`resultQueue`,[]),m(this,`busy`,!1),m(this,`exited`,!1),m(this,`exitCtrl`,new AbortController),m(this,`worker`),m(this,`multiThread`),m(this,`nbThread`),m(this,`useAsyncFile`),m(this,`fileBlobs`,new Map),this.resources=e,this.nbThread=t,this.multiThread=t>0,this.logger=r,this.suppressNativeLog=n,this.useAsyncFile=P(e.compat)}compileWasm(){return h(this,null,function*(){let e=this.resources.wasmPath,t=()=>fetch(e,{credentials:`same-origin`,signal:this.exitCtrl.signal});if(typeof WebAssembly.compileStreaming==`function`)try{return yield WebAssembly.compileStreaming(t())}catch(e){this.throwIfExited(),this.logger.warn(`wasm streaming compile failed: ${e}; falling back to ArrayBuffer instantiation`)}let n=yield t();if(!n.ok)throw Error(`Failed to fetch wasm from ${e}`);return yield WebAssembly.compile(yield n.arrayBuffer())})}getModuleCode(e){return h(this,null,function*(){let t;if(!this.resources.jsPath)return this.getEmbeddedModuleCode(e);if(this.resources.jsPath.code)t=this.resources.jsPath.code;else if(j(this.resources.jsPath)){let e=yield fetch(this.resources.jsPath,{signal:this.exitCtrl.signal});if(!e.ok)throw Error(`Failed to fetch worker code from ${this.resources.jsPath}`);t=yield e.text()}else throw Error(`No JS code provided for worker`);return t.includes(`var Module`)?t:(this.logger.warn(`The worker JS has no emscripten code, using the JS embedded in the wasm file. The "worker" option of setCompat() is no longer needed.`),this.getEmbeddedModuleCode(e))})}getEmbeddedModuleCode(e){let t=WebAssembly.Module.customSections(e,We);if(t.length===0)throw Error(`The wasm file "${this.resources.wasmPath}" does not contain the JS code ("${We}" section). Make sure the wasm file comes from the same version of wllama.`);return new TextDecoder().decode(t[0])}throwIfExited(){if(this.exited)throw new Y(`The model was unloaded`,`model_not_loaded`)}moduleInit(e,t){return h(this,null,function*(){let n,r;try{n=yield this.compileWasm(),r=Ge+(yield this.getModuleCode(n))}catch(e){throw this.throwIfExited(),e}this.throwIfExited(),this.resources.noWebGPU&&(r=`try{Object.defineProperty(WorkerNavigator.prototype,"gpu",{get:()=>({requestAdapter:async()=>null})});}catch(e){}`+r);let i=r.replace(`var Module`,`var ___Module`),a={pathConfig:{"wllama.wasm":this.resources.wasmPath},nbThread:this.nbThread,compat:this.resources.compat},o=[`const RUN_OPTIONS = ${JSON.stringify(a)};`,Ie,`function wModuleInit() { ${i}; return Module; }`,Le,Pe].join(`;

`);this.worker=ke(o),this.worker.onmessage=this.onRecvMsg.bind(this),this.worker.onerror=this.logger.error;let s=yield this.pushTask({verb:`module.init`,args:[new Blob([Le,`;
`,r],{type:`text/javascript`}),this.useAsyncFile,n,t],callbackId:this.taskId++}),c=[];for(let t of e){let e=!this.useAsyncFile,n=yield this.fileAlloc(t.name,t.blob.size,e,this.useAsyncFile?ze(t.blob):void 0);c.push(d({id:n},t)),this.useAsyncFile&&this.fileBlobs.set(t.name,t.blob)}return this.useAsyncFile||(yield Promise.all(c.map(e=>this.fileWrite(e.id,e.blob)))),s})}wllamaStart(){return h(this,null,function*(){let e=yield this.pushTask({verb:`wllama.start`,args:[],callbackId:this.taskId++});return this.parseResult(e)})}wllamaAction(e,t){return h(this,null,function*(){let n=le(t),r=ce(yield this.pushTask({verb:`wllama.action`,args:[e,n],callbackId:this.taskId++}));if(r._name===`erro_evt`)throw new Y(r.message,`inference_error`);return r})}wllamaExit(){return h(this,null,function*(){this.worker&&this.worker.terminate(),this.exited=!0,this.exitCtrl.abort(),this.rejectAll(new Y(`The model was unloaded`,`model_not_loaded`))})}rpcServe(e,t){return h(this,null,function*(){yield this.pushTask({verb:`rpc.serve`,args:[e,t],callbackId:this.taskId++})})}wllamaDebug(){return h(this,null,function*(){let e=yield this.pushTask({verb:`wllama.debug`,args:[],callbackId:this.taskId++});return JSON.parse(e)})}fileAlloc(e,t,n,r){return h(this,null,function*(){return(yield this.pushTask({verb:`fs.alloc`,args:[e,t,n,r],callbackId:this.taskId++})).fileId})}fileWrite(e,t){return h(this,null,function*(){let n=t.stream().getReader(),r=0;for(;;){let{done:t,value:i}=yield n.read();if(t)break;let a=i.byteLength;yield this.pushTask({verb:`fs.write`,args:[e,i,r],callbackId:this.taskId++},[i.buffer]),r+=a}})}fileReadResponse(e,t,n){return h(this,null,function*(){var r;try{let r=this.fileBlobs.get(e);if(!r)throw Error(`blob not found for name="${e}"`);let i=yield r.slice(t,t+n).arrayBuffer();this.worker.postMessage({verb:`fs.read_res`,args:[i]},{transfer:[i]})}catch(e){this.logger.error(`fileReadResponse failed, terminating worker:`,e),(r=this.worker)==null||r.terminate(),this.worker=void 0,this.abort(`File read failed: ${e}`,e.stack||``)}})}parseResult(e){let t=JSON.parse(e);if(t&&t.error)throw new ut(`Unknown error, please see console.log`,``);return t}pushTask(e,t){return new Promise((n,r)=>{this.exited?r(new Y(`The model was unloaded`,`model_not_loaded`)):(this.taskQueue.push({resolve:n,reject:r,param:e,buffers:t}),this.runTaskLoop())})}runTaskLoop(){return h(this,null,function*(){if(!this.busy){for(this.busy=!0;;){let e=this.taskQueue.shift();if(!e)break;this.resultQueue.push(e),this.worker.postMessage(e.param,Oe()?void 0:{transfer:e.buffers??[]})}this.busy=!1}})}onRecvMsg(e){if(!e.data)return;let{verb:t,args:n}=e.data;if(t&&t.startsWith(`console.`)){if(this.suppressNativeLog)return;t.endsWith(`debug`)&&this.logger.debug(...n),t.endsWith(`log`)&&this.logger.log(...n),t.endsWith(`warn`)&&this.logger.warn(...n),t.endsWith(`error`)&&this.logger.error(...n);return}if(t===`signal.abort`){let[e,t,r,i]=n;i&&this.logger.error(i);let a=``,o=String(t).replace(`Build with -sASSERTIONS for more info.`,``);e===`abort`?(o=`(ABORT) ${o}`,a=r.replace(/\|/g,`
`)):e===`exception`&&(a=r),this.logger.error(`Stack trace (${e}):
`+a),this.abort(o,a);return}if(t===Ue){let[e,t,r]=n;this.fileReadResponse(e,t,r).catch(()=>{});return}let{callbackId:r,result:i,err:a}=e.data;if(r){let e=this.resultQueue.findIndex(e=>e.param.callbackId===r);if(e!==-1){let t=this.resultQueue.splice(e,1)[0];a?t.reject(a):t.resolve(i)}else this.logger.error(`Cannot find waiting task with callbackId = ${r}`)}}abort(e,t){this.rejectAll(new ut(e.length==0?`(unknown error)`:e,t))}rejectAll(e){for(;this.resultQueue.length>0;){let t=this.resultQueue.pop();if(!t)break;t.reject(e)}for(;this.taskQueue.length>0;){let t=this.taskQueue.pop();if(!t)break;t.reject(e)}}},R=`https://huggingface.co`,Ke=[`Q4_K_M`,`Q8_0`];function qe(e,t){return h(this,null,function*(){let n=`${R}/api/models/${e}/tree/main?recursive=true`,r={Accept:`application/json`};t&&(r.Authorization=`Bearer ${t}`);let i=yield fetch(n,{headers:r});if(!i.ok){let e=i.statusText;try{e=(yield i.json()).error??e}catch{}throw Error(`HF API error (${i.status}): ${e}`)}return i.json()})}function z(e,t){let n=t.match(/^(.+)-(\d{5})-of-(\d{5})\.gguf$/i);if(!n)return t;let r=`${n[1]}-00001-of-${n[3]}.gguf`;return e.some(e=>e.path===r)?r:t}function Je(e,t,n){let r=e.filter(e=>{if(e.type!==`file`||!e.path.toLowerCase().endsWith(`.gguf`))return!1;let t=e.path.toLowerCase().includes(`mmproj`);return n?t:!t});if(r.length===0)return null;if(t){let e=t.toUpperCase(),n=r.find(t=>t.path.toUpperCase().includes(e));return n?z(r,n.path):null}for(let e of Ke){let t=r.find(t=>t.path.toUpperCase().includes(e));if(t)return z(r,t.path)}return z(r,r[0].path)}function Ye(e){return h(this,null,function*(){let{repo:t,file:n,quant:r,mmprojFile:i,mmprojQuant:a,hfToken:o}=e,s=yield qe(t,o),c=n??Je(s,r,!1);if(!c)throw Error(`No GGUF file found in repo "${t}"`);let l={url:`${R}/${t}/resolve/main/${c}`};if(i||a!==void 0){let e=i??Je(s,a,!0);e&&(l.mmprojUrl=`${R}/${t}/resolve/main/${e}`)}if(o){let e=new URLSearchParams({token:o});l.url+=`?${e}`,l.mmprojUrl&&(l.mmprojUrl+=`?${e}`)}return l})}function Xe(e,t){return h(this,null,function*(){if(!e.includes(`/resolve/`))return;let n=e.replace(`/resolve/`,`/raw/`);try{let e=(yield fetch(n,{headers:t}).then(e=>e.text())).match(/^oid sha256:([0-9a-f]{64})$/m);return e?e[1]:void 0}catch{return}})}function B(e){return{algorithm:`SHA-256`,value:e}}var Ze=class{isSupported(){return typeof navigator<`u`&&typeof navigator.crossOriginStorage?.getFileHandle==`function`}read(e){return h(this,null,function*(){try{return(yield navigator.crossOriginStorage.getFileHandle(B(e))).getFile()}catch{return null}})}write(e,t){return h(this,null,function*(){let n=yield(yield navigator.crossOriginStorage.getFileHandle(B(e),{create:!0,origins:`*`})).createWritable(),r=t.getReader();try{for(;;){let{done:e,value:t}=yield r.read();if(e)break;yield n.write(t)}}finally{yield n.close()}})}getSize(e){return h(this,null,function*(){try{return(yield(yield navigator.crossOriginStorage.getFileHandle(B(e))).getFile()).size}catch{return-1}})}list(){return h(this,null,function*(){throw Error(`not implemented`)})}delete(e){return h(this,null,function*(){throw Error(`not implemented`)})}},Qe=class{constructor(){m(this,`cos`,new Ze),m(this,`priv`,new Be)}isSupported(){return this.priv.isSupported()}read(e,t){return h(this,null,function*(){if(t?.sha256&&this.cos.isSupported()){let e=yield this.cos.read(t.sha256);if(e)return e}return this.priv.read(e)})}write(e,t,n,r=0){return h(this,null,function*(){if(n?.sha256&&this.cos.isSupported()){if(r>0)throw Error(`COS backend cannot write at an offset`);yield this.cos.write(n.sha256,t)}else yield this.priv.write(e,t,void 0,r)})}canWriteAt(e){return!(e?.sha256&&this.cos.isSupported())}openWriter(e,t,n){if(!this.canWriteAt(n))throw Error(`COS backend cannot write at an offset`);return this.priv.openWriter(e,t)}getSize(e,t){return h(this,null,function*(){if(t?.sha256&&this.cos.isSupported()){let e=yield this.cos.getSize(t.sha256);if(e!==-1)return e}return this.priv.getSize(e)})}list(){return h(this,null,function*(){return this.priv.list()})}delete(e){return h(this,null,function*(){return this.priv.delete(e)})}},V=`__metadata__`,H=`__partial__`,$e=5,et=4,U={partsMinSize:67108864,partSize:33554432,savePrefixEvery:268435456},tt=`polyfill_for_older_version`;function W(e){if(e&&e.sha256)return{sha256:e.sha256}}var nt=class{constructor(e=[new Qe]){m(this,`sb`);for(let t of e)if(t.isSupported()){this.sb=t;return}throw Error(`No supported storage backend found`)}getNameFromURL(e){return h(this,null,function*(){return K(e,``)})}write(e,t,n){return h(this,null,function*(){yield this.sb.write(e,t),yield this.writeMetadata(e,n)})}download(e){return h(this,arguments,function*(e,t={}){var n,r;let i=yield K(e,``),a=yield Xe(e,t.headers??{}),o=a?{sha256:a}:void 0,s=(n=this.sb).canWriteAt?.call(n,o)??!1,c=0,u=``,f=yield this.sb.getSize(i,o);if(f!==-1){let n=yield this.readMetadata(i);if(n?.originalURL===e&&n.originalSize===f){let e=d(d({},n),t.metadataAdditional??{});JSON.stringify(e)!==JSON.stringify(n)&&(yield this.writeMetadata(i,e));return}let r=n?null:yield this.readMetadata(`${H}${i}`),o=Math.min(r?.contiguous??f,f);if(s&&r?.originalURL===e&&ot(r.etag)&&o<r.originalSize)c=o,u=r.etag;else{let n=yield fetch(e,d({method:`HEAD`},t.headers?{headers:t.headers}:{})),o=parseInt(n.headers.get(`content-length`)??`0`,10),s=at(n.headers.get(`etag`)),c=r?.contiguous===void 0||r.contiguous===o;if(o>0&&o===f&&c){yield this.writeMetadata(i,d({originalURL:e,originalSize:o,etag:s,sha256:a},t.metadataAdditional??{}));return}yield this.sb.delete(i),yield this.sb.delete(`${V}${i}`)}}let p=t.retries??$e,m=t.progressCallback,h=0,g=0,_=0,v=c,y=c>0,b=c,x=s,S=it(t.headers);for(;;){let n=!1;try{let r=yield fetch(e,d({headers:d(d({},S),c>0||x?{Range:`bytes=${c}-`}:{})},t.signal?{signal:t.signal}:{}));if(r.status===416&&c>0){c=0,y=!1;continue}if(!r.ok||!r.body)throw new rt(`Failed to fetch ${e}: HTTP ${r.status}`);let a=r.headers.get(`etag`)??``,l=G(r);if(c>0){if((r.status!==206||a!==u||l?.start!==c)&&(c=0,y=!1,r.status===206)){yield r.body.cancel();continue}}else if(r.status===206&&!l){if(yield r.body.cancel(),!x)throw Error(`A partial response that cannot be checked: ${e}`);x=!1;continue}else if(r.status===206&&l&&l.start!==0)throw yield r.body.cancel(),Error(`Wrong range from the server: ${e}`);u=a,h=r.status===206?l?.total??0:parseInt(r.headers.get(`content-length`)??`0`,10),y=s&&ot(u)&&h>0,y&&c===0&&(yield this.sb.delete(i),yield this.writeMetadata(`${H}${i}`,{originalURL:e,originalSize:h,etag:u})),g=c;let f=t.connections??et;if(y&&r.status===206&&f>1&&h-c>=U.partsMinSize&&this.sb.openWriter){let n=0;if(yield this.downloadParts({url:e,fileKey:i,hint:o,response:r,offset:c,total:h,etag:u,connections:f,options:t,onBytes:e=>{g+=e;let t=Date.now();m&&t-n>100&&(n=t,m({loaded:g,total:h}))},onPrefix:e=>b=e}),m?.({loaded:g,total:h}),g<h)throw Error(`Incomplete download: ${g} of ${h} bytes`);break}let p=0,_=new TransformStream({transform(e,t){if(g+=e.byteLength,m){let e=Date.now();e-p>100&&(p=e,m({loaded:g,total:h}))}t.enqueue(e)},flush(){m?.({loaded:g,total:h||g})}});if(n=!0,yield this.sb.write(i,r.body.pipeThrough(_),o,c),h>0&&g<h)throw Error(`Incomplete download: ${g} of ${h} bytes`);break}catch(e){if(e instanceof rt||t.signal?.aborted||e?.name===`QuotaExceededError`||e?.name===`NoModificationAllowedError`)throw e;let a=y?yield this.sb.getSize(i,o):0,s=Math.min(a,n?g:b);if(b=s,s>v?(_=0,v=s):_++,p===0||_>p)throw e;c=Math.max(s,0),_>0&&(yield pe(1e3*l(2,_-1)),(r=t.signal)==null||r.throwIfAborted())}}let C=d({originalURL:e,originalSize:h||g,etag:at(u)},t.metadataAdditional??{});a&&(C.sha256=a),yield this.writeMetadata(i,C),yield this.sb.delete(`${V}${H}${i}`)})}downloadParts(e){return h(this,null,function*(){var t,n;let{url:r,fileKey:i,offset:a,total:o,etag:s}=e,c=U.partSize,l=Math.ceil((o-a)/c),u=e=>[a+e*c,Math.min(o,a+(e+1)*c)],p=Promise.resolve(),m=e=>p=p.then(()=>this.writeMetadata(`${H}${i}`,{originalURL:r,originalSize:o,etag:s,contiguous:e}));yield m(a),e.onPrefix(a);let g=yield this.sb.openWriter(i,a,e.hint),_=new AbortController,v=()=>_.abort();(t=e.options.signal)==null||t.addEventListener(`abort`,v);let y=Array(l).fill(!1),b=0,x=a,S=t=>h(this,null,function*(){for(y[t]=!0;b<l&&y[b];)b++;let n=Math.min(o,a+b*c);e.onPrefix(n),n-x>=U.savePrefixEvery&&(x=n,yield m(n))}),C=(t,n,r)=>h(this,null,function*(){let i=t.getReader(),a=()=>i.cancel().catch(()=>{});_.signal.addEventListener(`abort`,a);let o=n;try{for(;o<r;){let{done:t,value:n}=yield i.read();if(t&&_.signal.aborted)throw new DOMException(`Aborted`,`AbortError`);if(t)throw Error(`Incomplete part: ${o} of ${r} bytes`);let a=Math.min(n.byteLength,r-o);yield g.write(o,n.subarray(0,a)),o+=a,e.onBytes(a)}}finally{_.signal.removeEventListener(`abort`,a),i.cancel().catch(()=>{})}}),w=1,T=()=>h(this,null,function*(){for(var t;w<l;){let n=w++,[i,a]=u(n),c=yield fetch(r,{headers:f(d({},it(e.options.headers)),{Range:`bytes=${i}-${a-1}`}),signal:_.signal});if(c.status!==206||!c.body||(c.headers.get(`etag`)??``)!==s||G(c)?.start!==i||G(c)?.total!==o)throw(t=c.body)==null||t.cancel().catch(()=>{}),Error(`The file changed on the server or the range is not supported: ${r}`);yield C(c.body,i,a),yield S(n)}}),E=[h(this,null,function*(){yield C(e.response.body,...u(0)),yield S(0),yield T()}),...Array.from({length:e.connections-1},T)].map(e=>e.catch(e=>{throw _.abort(),e})),ee=yield Promise.allSettled(E);(n=e.options.signal)==null||n.removeEventListener(`abort`,v),yield g.close();let D=ee.flatMap(e=>e.status===`rejected`?[e.reason]:[]);if(D.length>0)throw e.options.signal?.aborted?e.options.signal.reason:D.find(e=>e?.name!==`AbortError`)??D[0]})}open(e){return h(this,null,function*(){let t=W(yield this.getMetadata(e)),n=yield this.sb.read(e,t);if(n)return n;let r=yield K(e,``),i=W(yield this.getMetadata(r));return this.sb.read(r,i)})}getSize(e){return h(this,null,function*(){let t=W(yield this.getMetadata(e));return this.sb.getSize(e,t)})}getMetadata(e){return h(this,null,function*(){let t=yield this.readMetadata(e);if(t)return t;let n=yield this.sb.getSize(e);return n>0?{etag:tt,originalSize:n,originalURL:``}:null})}readMetadata(e){return h(this,null,function*(){let t=yield this.sb.read(`${V}${e}`);if(!t)return null;try{return yield new Response(t).json()}catch{return null}})}list(){return h(this,null,function*(){let e=yield this.sb.list(),t={};for(let{key:n}of e)if(n.startsWith(V)){let e=yield this.sb.read(n);if(e){let r=yield new Response(e).json().catch(()=>null);t[n.slice(V.length)]=r}}let n=[];for(let{key:r,size:i}of e)r.startsWith(V)||n.push({name:r,size:i,metadata:t[r]||{originalSize:i,originalURL:``,etag:``}});return n})}clear(){return h(this,null,function*(){yield this.deleteMany(()=>!0)})}delete(e){return h(this,null,function*(){let t=yield this.getNameFromURL(e);yield this.deleteMany(n=>n.name===e||n.name===t)})}deleteMany(e){return h(this,null,function*(){let t=yield this.list();for(let n of t)e(n)&&(yield this.sb.delete(n.name),yield this.sb.delete(`${V}${n.name}`),yield this.sb.delete(`${V}${H}${n.name}`))})}writeMetadata(e,t){return h(this,null,function*(){let n=new Blob([JSON.stringify(t)],{type:`text/plain`});yield this.sb.write(`${V}${e}`,n.stream())})}},rt=class extends Error{};function it(e){return Object.fromEntries(Object.entries(e??{}).filter(([e])=>e.toLowerCase()!==`range`))}function at(e){return(e||``).replace(/[^A-Za-z0-9]/g,``)}function ot(e){return!!e&&!e.startsWith(`W/`)}function G(e){let t=/^bytes (\d+)-\d+\/(\d+|\*)$/.exec(e.headers.get(`content-range`)??``);return t?{start:parseInt(t[1],10),total:t[2]===`*`?0:parseInt(t[2],10)}:null}function K(e,t){return h(this,null,function*(){let n=yield crypto.subtle.digest(`SHA-1`,new TextEncoder().encode(e));return`${t}${Array.from(new Uint8Array(n)).map(e=>e.toString(16).padStart(2,`0`)).join(``)}_${e.split(`/`).pop()}`})}var st=3,ct=(e=>(e.VALID=`valid`,e.INVALID=`invalid`,e.DELETED=`deleted`,e))(ct||{}),q=class{constructor(e,t,n,r,i={}){m(this,`modelManager`),m(this,`url`),m(this,`mmprojUrl`),m(this,`draftUrl`),m(this,`loraUrls`),m(this,`size`),m(this,`files`),this.modelManager=e,this.url=t,this.mmprojUrl=n,this.draftUrl=i.draftUrl,this.loraUrls=i.loraUrls??[],r?(this.files=this.getAllFiles(r),this.size=A(this.files.map(e=>e.metadata.originalSize))):(this.files=[],this.size=0)}open(){return h(this,null,function*(){if(this.size===-1)throw new Y(`Model is deleted from the cache; Call ModelManager.downloadModel to re-download the model`,`load_error`);let e=[];for(let t of this.files){let n=yield this.modelManager.cacheManager.open(t.name);if(!n)throw Error(`Failed to open file ${t.name}; Hint: the model may be invalid, please refresh it`);e.push(n)}return e})}validate(){let e=this.getAllUrls().length;if(this.size===-1)return`deleted`;if(this.size<16||this.files.length!==e)return`invalid`;for(let e of this.files)if(!e.metadata||e.metadata.originalSize!==e.size)return`invalid`;return`valid`}refresh(){return h(this,arguments,function*(e={}){let t=this.getAllUrls(),n=t.map((e,t)=>({url:e,index:t}));this.modelManager.logger.debug(`Downloading model files:`,t);let r=this.modelManager.params.parallelDownloads??st,i=yield this.getTotalDownloadSize(t),a=[],o=()=>h(this,null,function*(){for(;n.length>0;){let t=n.shift();if(!t)break;yield this.modelManager.cacheManager.download(t.url,f(d({},e),{metadataAdditional:{originalURL:t.url,mmprojURL:this.mmprojUrl,draftURL:this.draftUrl,loraURLs:this.loraUrls.length?this.loraUrls:void 0},progressCallback:({loaded:n})=>{var r;a[t.index]=n,(r=e.progressCallback)==null||r.call(e,{loaded:A(a),total:i})}}))}}),s=[];for(let e=0;e<r;e++)s.push(o()),a.push(0);if(yield Promise.all(s),this.files=this.getAllFiles(yield this.modelManager.cacheManager.list()),this.files.length!==t.length)throw Error(`Model file not found after download: ${this.url}`);this.size=this.files.reduce((e,t)=>e+t.metadata.originalSize,0)})}remove(){return h(this,null,function*(){this.files=this.getAllFiles(yield this.modelManager.cacheManager.list()),yield this.modelManager.cacheManager.deleteMany(e=>!!this.files.find(t=>t.name===e.name)),this.size=-1})}getAllUrls(){let e=[...J.parseModelUrl(this.url)];return this.mmprojUrl&&e.push(this.mmprojUrl),this.draftUrl&&e.push(this.draftUrl),e.push(...this.loraUrls),[...new Set(e)]}getAllFiles(e){let t=[];for(let n of this.getAllUrls()){let r=e.find(e=>e.metadata.originalURL===n);r&&t.push(r)}return t}getTotalDownloadSize(e){return h(this,null,function*(){return A((yield Promise.all(e.map(e=>fetch(e,{method:`HEAD`})))).map(e=>Number(e.headers.get(`content-length`)||`0`)))})}},J=class e{constructor(e={}){m(this,`cacheManager`),m(this,`params`),m(this,`logger`),this.cacheManager=e.cacheManager||new nt,this.params=e,this.logger=e.logger||console}static parseModelUrl(e){if(Array.isArray(e))return e;let t=/-(\d{5})-of-(\d{5})\.gguf(?:\?.*)?$/,n=e.match(/\.gguf(\?.*)?$/)?.[1]??``,r=e.match(t);if(!r)return[e];let i=e.replace(t,``),a=r[2];return Array.from({length:Number(a)},(e,t)=>(t+1).toString().padStart(5,`0`)).map(e=>`${i}-${e}-of-${a}.gguf${n}`)}getModels(){return h(this,arguments,function*(t={}){let n=yield this.cacheManager.list(),r=[];for(let t of n){if(!t.metadata.originalURL)continue;let i=e.parseModelUrl(t.metadata.originalURL),a=t.metadata.mmprojURL,o=i.length===1||i[0]===t.metadata.originalURL,s=t.metadata.originalURL===t.metadata.draftURL||!!t.metadata.loraURLs?.includes(t.metadata.originalURL);o&&!s&&r.push(new q(this,t.metadata.originalURL,a,n,{draftUrl:t.metadata.draftURL,loraUrls:t.metadata.loraURLs}))}return t.includeInvalid||(r=r.filter(e=>e.validate()===`valid`)),r})}downloadModel(e){return h(this,arguments,function*(e,t={}){let n=j(e)?{url:e}:e;if(!De(n.url))throw new Y(`Invalid model URL: ${n.url}; URL must ends with ".gguf"`,`download_error`);let r=new q(this,n.url,n.mmprojUrl,void 0,{draftUrl:n.draftUrl,loraUrls:n.loraUrls});return r.validate()!==`valid`&&(yield r.refresh(t)),r})}getModelOrDownload(e){return h(this,arguments,function*(e,t={}){var n;let r=yield this.getModels(),i=(e,t)=>e.length===t.length&&e.every((e,n)=>e===t[n]),a=r.find(t=>t.url===e.url&&t.mmprojUrl===e.mmprojUrl&&t.draftUrl===e.draftUrl&&i(t.loraUrls,e.loraUrls??[]));return a?((n=t.progressCallback)==null||n.call(t,{loaded:a.size,total:a.size}),a):this.downloadModel(e,t)})}clear(){return h(this,null,function*(){yield this.cacheManager.clear()})}},lt={wasm:`https://cdn.jsdelivr.net/npm/@wllama/wllama-compat@4.0.0/wasm/wllama.wasm`};f(d({},console),{debug:()=>{}});var Y=class extends Error{constructor(e,t=`unknown_error`){super(e),m(this,`type`),this.type=t}},X=class extends Error{constructor(){super(`Operation aborted`),m(this,`name`,`AbortError`)}},ut=class extends Error{constructor(e,t){super(e),m(this,`name`,`RuntimeError`),m(this,`stack`),this.stack=t}},dt=e=>{let t=new Int16Array(e.length);for(let n=0;n<e.length;n++)t[n]=Math.max(-1,Math.min(1,e[n]))*32767;let n=new Uint8Array(t.buffer),r=``;for(let e=0;e<n.length;e+=32768)r+=String.fromCharCode(...n.subarray(e,e+32768));return btoa(r)},ft=8,pt=20,mt=class{constructor(e,t){this.proxy=e,this.reqId=t,m(this,`closed`,!1),m(this,`pending`,[]),m(this,`wakeUp`,()=>{}),m(this,`sent`,!1)}send(e){return h(this,null,function*(){if(!(yield this.proxy.wllamaAction(`realtime_send`,{_name:`rtsd_req`,req_id:this.reqId,data_json:JSON.stringify(e)})).success)throw new Y(`Realtime session is closed`,`inference_error`);this.sent=!0,this.wakeUp()})}appendAudio(e){return h(this,null,function*(){yield this.send({type:`input_audio_buffer.append`,audio:dt(e)})})}events(){return _(this,null,function*(){let e=0;for(;this.pending.length>0||!this.closed;){if(this.pending.length>0){yield this.pending.shift();continue}let t=yield new g(this.proxy.wllamaAction(`get_result`,{_name:`gres_req`,req_id:this.reqId}));t.has_more||(this.closed=!0),this.sent&&(this.sent=!1,e=0),t.data_json?(e=0,this.pending.push(...JSON.parse(t.data_json))):++e>ft&&(yield new g(new Promise(e=>{let t=setTimeout(e,pt);this.wakeUp=()=>{clearTimeout(t),e()}})))}})}close(){return h(this,null,function*(){this.closed||(this.closed=!0,this.pending=[],this.wakeUp(),yield this.proxy.wllamaAction(`cancel`,{_name:`cncl_req`,req_id:this.reqId}))})}},Z=class e{constructor(e,t={}){if(m(this,`cacheManager`),m(this,`modelManager`),m(this,`compat`,null),m(this,`proxy`,null),m(this,`rpcWorkers`,[]),m(this,`exitCount`,0),m(this,`config`),m(this,`pathConfig`),m(this,`useMultiThread`,!1),m(this,`nbThreads`,1),m(this,`useEmbeddings`,!1),m(this,`useRerank`,!1),m(this,`loadedContextInfo`,null),m(this,`seed`),m(this,`bosToken`,-1),m(this,`eosToken`,-1),m(this,`eotToken`,-1),m(this,`eogTokens`,new Set),m(this,`addBosToken`,!1),m(this,`addEosToken`,!1),m(this,`mediaMarker`),m(this,`chatTemplate`),m(this,`metadata`),m(this,`hasEncoder`,!1),m(this,`decoderStartToken`,-1),m(this,`chatTemplateKwargs`,{}),Te(),!e)throw new Y(`AssetsPathConfig is required`);this.pathConfig=e,this.config=t,this.cacheManager=t.cacheManager??new nt,this.modelManager=t.modelManager??new J({cacheManager:this.cacheManager,logger:t.logger??console,parallelDownloads:t.parallelDownloads,allowOffline:t.allowOffline}),this.setCompat(`default`)}logger(){return this.config.logger??console}checkModelLoaded(){if(!this.isModelLoaded())throw new Y(`loadModel() is not yet called`,`model_not_loaded`)}static getLibllamaVersion(){return F}setCompat(e,t){this.compat=e==="default"?lt:e}isModelLoaded(){return!!this.proxy&&!!this.metadata}getBOS(){return this.bosToken}getEOS(){return this.eosToken}getEOT(){return this.eotToken}isTokenEOG(e){return e===this.eosToken||e===this.eotToken||this.eogTokens.has(e)}getDecoderStartToken(){return this.decoderStartToken}getModelMetadata(){return this.checkModelLoaded(),this.metadata}isMultithread(){return this.checkModelLoaded(),this.useMultiThread}getNumThreads(){return this.checkModelLoaded(),this.useMultiThread?this.nbThreads:1}isEncoderDecoderArchitecture(){return this.checkModelLoaded(),this.hasEncoder}mustAddBosToken(){return this.checkModelLoaded(),this.addBosToken}mustAddEosToken(){return this.checkModelLoaded(),this.addEosToken}getChatTemplate(){return this.checkModelLoaded(),this.chatTemplate??null}isSupportWebGPU(){return Ce()}loadModelFromUrl(e){return h(this,arguments,function*(e,t={}){let n=j(e)?{url:e}:e,r=t.useCache??!0?yield this.modelManager.getModelOrDownload(n,t):yield this.modelManager.downloadModel(n,t);return yield this.loadModel(r,t)})}loadModelFromHF(e){return h(this,arguments,function*(e,t={}){let n=yield Ye(e);return yield this.loadModelFromUrl(n,t)})}loadModel(e){return h(this,arguments,function*(e,t={}){let n;if(e instanceof q){let r=e;n=yield r.open();let i=r.draftUrl?r.files.findIndex(e=>e.metadata.originalURL===r.draftUrl):-1;if(i>=0){let[e]=n.splice(i,1);t=f(d({},t),{spec_draft_model:t.spec_draft_model??e})}}else n=[...e];if(n.some(e=>e.size===0))throw new Y(`Input model (or splits) must be non-empty Blob or File`,`load_error`);if(!this.pathConfig.default)throw new Y(`"default" is missing from pathConfig`,`load_error`);if(this.proxy)throw new Y(`Module is already initialized`,`load_error`);let r=yield be(),i=Math.floor((navigator.hardwareConcurrency||1)/2),a=t.n_threads??i;this.nbThreads=a,this.useMultiThread=r&&a>1;let o=(t.lora_adapters??[]).map(e=>d({},e)),s=o.flatMap(e=>e.blob?[e.blob]:[]),c;try{c=yield ye(n,t.spec_draft_model instanceof Blob?t.spec_draft_model:void 0,s)}catch(e){throw new Y(e.message,`load_error`)}let l=0,u=[...o.map(e=>{let t=e.blob?`/models/${c.loras[l++].name}`:e.path;if(!t)throw new Y(`A LoRA adapter needs a path or a blob`,`load_error`);return{path:t,scale:e.scale??1}}),...c.loras.slice(s.length).map(e=>({path:`/models/${e.name}`,scale:1}))],p=this.getWorkerResources();t.n_gpu_layers===0?p.noWebGPU=!0:N()&&Ce()&&(p.compat||M())&&this.logger().warn(`WebGPU on Firefox is slower than on other browsers, due to a Firefox bug (https://bugzilla.mozilla.org/show_bug.cgi?id=1870699). wllama works around most of it, see https://github.com/ngxson/wllama/issues/296`);let m=this.pickRpcWorkers(t,p),g=t.rpc_workers===void 0?this.autoRpcMemMax(c.llm,p):void 0;this.proxy=new L(p,this.useMultiThread?a:0,this.config.suppressNativeLog??!1,this.logger());let _=t.log_level??2;this.config.suppressNativeLog&&(_=9999);let v=this.proxy,y=[],b=()=>h(this,null,function*(){if(this.proxy===v)yield this.exit();else{yield v.wllamaExit();for(let e of y)yield e.wllamaExit()}}),x;try{let e=yield this.startRpcWorkers(m,p,y);yield v.moduleInit(c.all,e),this.logger().debug(`Calling wllamaStart...`);let n=yield v.wllamaStart();if(!n.success)throw new Y(`Error while calling start function, result = ${n}`);if(yield this.checkWasmVersion(n.version),this.logger().debug(`Loading model...`),x=yield v.wllamaAction(`load`,{_name:`load_req`,log_level:_,use_mmap:!P(p.compat),use_mlock:!1,n_gpu_layers:t.n_gpu_layers??99999,token_embd_on_gpu:t.token_embd_on_gpu??!0,rpc_mem_max:g,n_ctx:t.n_ctx??1024,n_threads:this.useMultiThread?a:1,n_ctx_auto:!1,mmproj_path:c.mmproj?`/models/${ge}`:void 0,model_paths:c.llm.map(e=>`models/${e.name}`),embeddings:t.embeddings,offload_kqv:t.offload_kqv,n_batch:t.n_batch,n_ubatch:t.n_ubatch,pooling_type:t.pooling_type,rope_scaling_type:t.rope_scaling_type,rope_freq_base:t.rope_freq_base,rope_freq_scale:t.rope_freq_scale,yarn_ext_factor:t.yarn_ext_factor,yarn_attn_factor:t.yarn_attn_factor,yarn_beta_fast:t.yarn_beta_fast,yarn_beta_slow:t.yarn_beta_slow,yarn_orig_ctx:t.yarn_orig_ctx,cache_type_k:t.cache_type_k,cache_type_v:t.cache_type_v,n_parallel:t.n_parallel??4,kv_unified:t.kv_unified??!0,flash_attn:t.flash_attn,swa_full:t.swa_full,chat_template:t.chat_template,jinja:t.jinja,reasoning:t.reasoning,image_min_tokens:t.image_min_tokens,image_max_tokens:t.image_max_tokens,warmup:t.warmup,no_kv_offload:t.no_kv_offload,mmproj_offload:t.mmproj_offload,cont_batching:t.cont_batching,n_keep:t.n_keep,ctx_shift:t.ctx_shift,cache_idle_slots:t.cache_idle_slots,n_cache_reuse:t.n_cache_reuse,lora_paths:u.length?u.map(e=>e.path):void 0,lora_scales:u.length?u.map(e=>e.scale??1):void 0,lora_init_without_apply:t.lora_init_without_apply,spec_draft_model:c.draft?`/models/${_e}`:t.spec_draft_model,spec_draft_ngl:t.spec_draft_ngl,spec_draft_n_max:t.spec_draft_n_max,spec_draft_n_min:t.spec_draft_n_min,spec_draft_p_min:t.spec_draft_p_min,spec_draft_threads:t.spec_draft_threads,spec_draft_threads_batch:t.spec_draft_threads_batch,spec_type:t.spec_type??c.draft?.spec_type,spec_ngram_simple_size_n:t.spec_ngram_simple_size_n,spec_ngram_simple_size_m:t.spec_ngram_simple_size_m,spec_ngram_simple_min_hits:t.spec_ngram_simple_min_hits,spec_ngram_mod_n_min:t.spec_ngram_mod_n_min,spec_ngram_mod_n_max:t.spec_ngram_mod_n_max,spec_ngram_mod_n_match:t.spec_ngram_mod_n_match,kv_overrides_keys:t.kv_overrides?Object.keys(t.kv_overrides):void 0,kv_overrides_vals:t.kv_overrides?Object.values(t.kv_overrides):void 0,reasoning_budget_tokens:t.reasoning_budget_tokens,reasoning_budget_message:t.reasoning_budget_message,reasoning_format:t.reasoning_format,skip_chat_parsing:t.skip_chat_parsing,prefill_assistant:t.prefill_assistant}),!x.success&&!x.n_rpc_workers)throw new Y(`Failed to load model`,`load_error`)}catch(e){throw yield b(),e}if(!x.success){this.logger().debug(`The model does not fit in one wasm instance, using ${x.n_rpc_workers} rpc workers`);let e=this.exitCount;if(yield b(),this.exitCount!==e+1)throw new Y(`exit() was called while the model was loading`,`load_error`);return yield this.loadModel(n,f(d({},t),{rpc_workers:x.n_rpc_workers}))}let S=f(d({},x),{metadata:{}});for(let e=0;e<x.metadata_key.length;e++)S.metadata[x.metadata_key[e]]=x.metadata_val[e];this.seed=t.seed,this.bosToken=S.token_bos,this.eosToken=S.token_eos,this.eotToken=S.token_eot,this.useEmbeddings=!!t.embeddings,this.useRerank=t.pooling_type==`rank`,this.metadata={hparams:{nVocab:S.n_vocab,nCtxTrain:S.n_ctx_train,nEmbd:S.n_embd,nLayer:S.n_layer},meta:S.metadata},this.hasEncoder=!!S.has_encoder,this.decoderStartToken=S.token_decoder_start,this.addBosToken=S.add_bos_token,this.addEosToken=S.add_eos_token,this.chatTemplate=S.metadata[`tokenizer.chat_template`],this.loadedContextInfo=S,this.eogTokens=new Set(S.list_tokens_eog),this.mediaMarker=S.media_marker,this.chatTemplateKwargs=t.default_template_kwargs??{},this.logger().debug({loadedCtxInfo:S})})}getLoadedContextInfo(){if(this.checkModelLoaded(),!this.loadedContextInfo)throw new Y(`Loaded context info is not available`);return d({},this.loadedContextInfo)}createEmbedding(e){return h(this,null,function*(){if(this.checkModelLoaded(),!this.useEmbeddings)throw new Y(`Embeddings is not enabled. Please set it via LoadModelParams.embeddings`);if(e.embd_normalize!==void 0&&(!Number.isInteger(e.embd_normalize)||e.embd_normalize<-1))throw new Y(`embd_normalize must be an integer >= -1`,`inference_error`);let{input:t,files:n}=this.prepareEmbeddingInput(e.input),r=yield this.proxy.wllamaAction(`embedding`,{_name:`embd_req`,data_json:JSON.stringify(f(d({},e),{input:t})),files:n.map(e=>new Uint8Array(e))});if(!r.success)throw new Y(r.message||`Model failed to start inference`,`inference_error`);return yield this.getResponse(e,!1,r.req_id)})}createRerank(e){return h(this,null,function*(){if(this.checkModelLoaded(),!this.useEmbeddings||!this.useRerank)throw new Y(`Rerank is not enabled. Please set it via LoadModelParams: embeddings = true and pooling_type = rank`);let t=e.top_n??e.documents.length,n=0,r=[];for(let t=0;t<e.documents.length;t++){let i=yield this.proxy.wllamaAction(`rerank`,{_name:`rrnk_req`,data_json:JSON.stringify({query:e.query,document:e.documents[t]})});if(!i.success)throw new Y(`Model failed to start reranking`,`inference_error`);let{score:a,tokens_evaluated:o}=yield this.getSingleResult(i.req_id,`reranking`);n+=o,r.push({index:t,score:a})}return r.sort((e,t)=>t.score-e.score),{model:this.getModelMetadata().meta[`general.name`]??``,object:`list`,usage:{prompt_tokens:n,total_tokens:n},results:r.slice(0,t).map(({index:e,score:t})=>({index:e,relevance_score:t}))}})}createSystemOne(e){return h(this,null,function*(){this.checkModelLoaded();let t=yield this.proxy.wllamaAction(`systemone`,{_name:`sys1_req`,data_json:JSON.stringify(e)});if(!t.success)throw new Y(`Model failed to start systemone`,`inference_error`);return yield this.getSingleResult(t.req_id,`systemone`)})}createSpeech(e){return h(this,null,function*(){this.checkModelLoaded();let t=this.getSpeechChunks(e,this.proxy);if(e.stream)return t;try{for(var n=v(t),r,i,a;r=!(i=yield n.next()).done;r=!1){let e=i.value;if(e.final)return{audio:e.audio,sample_rate:e.sample_rate}}}catch(e){a=[e]}finally{try{r&&(i=n.return)&&(yield i.call(n))}finally{if(a)throw a[0]}}throw new Y(`No speech result received`,`inference_error`)})}createTranscription(e){return h(this,null,function*(){if(this.checkModelLoaded(),!this.supportInputModality(`audio`))throw new Y(`Audio input is not supported by the loaded model`,`inference_error`);if(e.stream&&e.onData)yield this.createCompletionImpl(e);else if(e.stream)return yield this.createCompletionGenerator(e);else return yield this.createCompletionImpl(f(d({},e),{stream:!1}))})}createRealtimeSession(){return h(this,arguments,function*(e={}){this.checkModelLoaded();let t=this.seed===void 0?{}:{seed:this.seed},n=yield this.proxy.wllamaAction(`realtime_start`,{_name:`rtst_req`,data_json:JSON.stringify(d(d({},t),e))});if(!n.success)throw new Y(n.message||`Model failed to start realtime session`,`inference_error`);return new mt(this.proxy,n.req_id)})}createChatCompletion(e){return h(this,null,function*(){if(Object.keys(this.chatTemplateKwargs).length>0&&(e=f(d({},e),{chat_template_kwargs:d(d({},this.chatTemplateKwargs),e.chat_template_kwargs??{})})),e.stream&&e.onData)yield this.createCompletionImpl(e);else if(e.stream)return yield this.createCompletionGenerator(e);else return yield this.createCompletionImpl(f(d({},e),{stream:!1}))})}createCompletion(e){return h(this,null,function*(){if(e.stream&&e.onData)yield this.createCompletionImpl(e);else if(e.stream)return yield this.createCompletionGenerator(e);else return yield this.createCompletionImpl(f(d({},e),{stream:!1}))})}createCompletionImpl(e){return h(this,null,function*(){this.checkModelLoaded();let t=!!e.stream,n=!!e.messages,r=!!e.file,i={};this.seed!==void 0&&(i.seed=this.seed);let a=[];if(r){let t=e,{file:n}=t,r=p(t,[`file`]);a=[n];let i={};for(let e of[`stream`,`max_tokens`,`temperature`])r[e]!==void 0&&(i[e]=String(r[e]));e=d(d({},r),i)}if(n){let t=this.prepareMultimodalInput(e);e=t.params,a=t.files}let o=yield this.proxy.wllamaAction(`completion`,{_name:`cmpl_req`,is_chat:n,is_asr:r,data_json:JSON.stringify(d(d({},e),i)),files:a.map(e=>new Uint8Array(e))});if(!o.success)throw new Y(`Model failed to start inference`,`inference_error`);return yield this.getResponse(e,t,o.req_id)})}createCompletionGenerator(e){return new Promise(t=>{t(Ae(t=>{this.createCompletionImpl(f(d({},e),{onData:e=>t(e)})).then(()=>t(void 0,!0)).catch(e=>t(void 0,!1,e))})())})}supportInputModality(e){if(this.checkModelLoaded(),e===`image`)return!!this.loadedContextInfo.has_image_input;if(e===`audio`)return!!this.loadedContextInfo.has_audio_input;if(e===`video`)return!!this.loadedContextInfo.has_video_input;throw new Y(`Unsupported modality: `+e,`unknown_error`)}saveSlotState(e=0){return h(this,null,function*(){this.checkModelLoaded();let t=yield this.proxy.wllamaAction(`slot_save`,{_name:`slsv_req`,id_slot:e});if(!t.success)throw new Y(t.message||`Failed to save slot state`,`inference_error`);return t.data})}restoreSlotState(e,t=0){return h(this,null,function*(){this.checkModelLoaded();let n=yield this.proxy.wllamaAction(`slot_restore`,{_name:`slrs_req`,id_slot:t,data:e});if(!n.success)throw new Y(n.message||`Failed to restore slot state`,`inference_error`);return n.n_tokens})}tokenize(e){return h(this,arguments,function*(e,t={}){this.checkModelLoaded();let n=yield this.proxy.wllamaAction(`tokenize`,{_name:`tokn_req`,data_json:JSON.stringify({content:e,add_special:t.addSpecial??!1,parse_special:t.parseSpecial??!0,with_pieces:t.withPieces??!1})});return JSON.parse(n.data_json).tokens})}detokenize(e){return h(this,null,function*(){this.checkModelLoaded();let t=yield this.proxy.wllamaAction(`detokenize`,{_name:`dtkn_req`,data_json:JSON.stringify({tokens:e})});return JSON.parse(t.data_json).content})}exit(){return h(this,null,function*(){this.exitCount++;let e=this.proxy,t=this.rpcWorkers;this.proxy=null,this.rpcWorkers=[],yield e?.wllamaExit();for(let e of t)yield e.wllamaExit()})}pickRpcWorkers(t,n){if(t.rpc_workers!==void 0){let r=t.rpc_workers;if(!Number.isInteger(r)||r<0||r>Me)throw new Y(`rpc_workers must be an integer from 0 to ${Me}`,`load_error`);if(t.rpc_workers>0&&!this.useMultiThread)throw new Y(`rpc_workers needs multi-thread, see the Cross-Origin headers in README`,`load_error`);if(t.rpc_workers>0&&!P(n.compat))throw new Y(e.RPC_NEEDS_ASYNC_READ,`load_error`);return t.rpc_workers}return 0}autoRpcMemMax(t,n){let r=t.reduce((e,t)=>e+t.blob.size,0);if(!(r<Ne.autoMinSize)){if(P(n.compat))return this.useMultiThread?Ne.mainMemMax:void 0;if(r>=y.maxFileSize)throw new Y(e.RPC_NEEDS_ASYNC_READ,`load_error`)}}startRpcWorkers(e,t,n){return h(this,null,function*(){if(e<=0)return;let r=this.useMultiThread?this.nbThreads:0,i=[];for(let a=0;a<e;a++){let e=5001+a,o=new SharedArrayBuffer(33554496),s=new L(f(d({},t),{noWebGPU:!0}),r,this.config.suppressNativeLog??!1,this.logger());this.rpcWorkers.push(s),n.push(s),yield s.moduleInit([],{env:{},channels:[{port:e,sab:o,role:`server`}]}),yield s.rpcServe(e,Math.max(r,1)),i.push({port:e,sab:o,role:`client`})}return{env:{WLLAMA_RPC_SERVERS:i.map(e=>`127.0.0.1:${e.port}`).join(`,`)},channels:i}})}testBackendOps(){return h(this,arguments,function*(e=[]){if(!this.pathConfig.default)throw new Y(`"default" is missing from pathConfig`,`load_error`);if(!(yield be()))throw new Y(`Multi-threading is required to run backend ops tests, but it is not supported in the current environment.`);let t=new L(this.getWorkerResources(),0,this.config.suppressNativeLog??!1,this.logger());try{yield t.moduleInit([]);let n=yield t.wllamaStart();if(!n.success)throw new Y(`Error while calling start function, result = ${n}`);let r=yield t.wllamaAction(`test_backend_ops`,{_name:`tbop_req`,args:[`test-backend-ops`,...e]});return{retcode:r.retcode,success:r.success}}finally{yield t.wllamaExit()}})}_getDebugInfo(){return h(this,null,function*(){return this.checkModelLoaded(),yield this.proxy.wllamaDebug()})}jsonDecode(e){try{return JSON.parse(e)}catch{throw this.logger().error(`Failed to parse JSON:`,e),new Y(`Failed to parse model output`,`inference_error`)}}replaceMedia(e,t){return e.map(e=>{if(e.type===`text`)return e;if(!this.mediaMarker)throw new Y(`Media marker is undefined`,`inference_error`);return t.push(e.data),{type:`text`,text:this.mediaMarker}})}prepareMultimodalInput(e){let t=e.messages,n=[],r=[];for(let e of t)Array.isArray(e.content)?n.push(f(d({},e),{content:this.replaceMedia(e.content,r)})):n.push(e);return{params:f(d({},e),{messages:n}),files:r}}prepareEmbeddingInput(e){let t=[],n=e=>typeof e==`object`&&!!e&&`type`in e&&(e.type===`text`||e.type===`image`),r=e=>Array.isArray(e)&&e.length>0&&e.every(n),i=e=>{if(e.some(e=>e.type===`text`&&typeof e.text!=`string`))throw new Y(`Text input must contain a string in "text"`,`inference_error`);let n=this.replaceMedia(e,t).map(e=>e.text).join(``);if(n.length===0)throw new Y(`Input content cannot be empty`,`inference_error`);return n},a=e;if(r(e)?a=i(e):Array.isArray(e)&&e.length>0&&e.every(r)&&(a=e.map(i)),t.length>0&&!this.supportInputModality(`image`))throw new Y(`Image input is not supported by the loaded model`,`inference_error`);return{input:a,files:t}}cancelRequest(e){return h(this,null,function*(){try{yield this.proxy.wllamaAction(`cancel`,{_name:`cncl_req`,req_id:e})}catch(t){this.logger().warn(`Failed to cancel request`,e,t)}})}getSpeechChunks(e,t){return _(this,null,function*(){let n=e,{speaker_ref:r,abortSignal:i}=n,a=p(n,[`speaker_ref`,`abortSignal`]);if(i?.aborted)throw new X;if(this.proxy!==t)throw new Y(`The model of this speech stream is not loaded anymore`,`inference_error`);let o=this.seed===void 0?{}:{seed:this.seed},s=yield new g(t.wllamaAction(`tts`,{_name:`tts__req`,data_json:JSON.stringify(d(d({},o),a)),files:r?[new Uint8Array(r)]:[]}));if(!s.success)throw new Y(s.message||`Model failed to start speech generation`,`inference_error`);let c=s.req_id,l=()=>h(this,null,function*(){this.proxy===t&&(yield this.cancelRequest(c))}),u=()=>void l();i?.addEventListener(`abort`,u,{once:!0});let f=!1;try{for(;;){if(i?.aborted)throw new X;let e=yield new g(t.wllamaAction(`get_result`,{_name:`gres_req`,req_id:c}));if(i?.aborted)throw new X;if(f=!e.has_more,e.data_json){let t=this.jsonDecode(e.data_json);if(e.is_error)throw new Y(t.message||`Unknown speech error`,`inference_error`);yield{audio:e.data_raw.slice().buffer,sample_rate:t.sample_rate,final:t.final}}if(f)return}}finally{i?.removeEventListener(`abort`,u),f||(yield new g(l()))}})}getSingleResult(e,t){return h(this,null,function*(){let n=!1;try{for(;;){let r=yield this.proxy.wllamaAction(`get_result`,{_name:`gres_req`,req_id:e}),i=r.data_json;if(i&&i.length>0){if(r.is_error)throw new Y(this.jsonDecode(i).message||`Unknown ${t} error`,`inference_error`);return n=!0,this.jsonDecode(i)}if(!r.has_more){n=!0;break}}throw new Y(`No ${t} result received`,`inference_error`)}finally{n||(yield this.cancelRequest(e))}})}getResponse(e,t,n){return h(this,null,function*(){var r;let i=null,a=!1;try{for(;;){if(e.abortSignal?.aborted)throw new X;let o=yield this.proxy.wllamaAction(`get_result`,{_name:`gres_req`,req_id:n}),s=o.data_json;if(!s||s.length===0){if(o.has_more)continue;a=!0;break}if(s==`null`)continue;let c=this.jsonDecode(s);if(i=c,o.is_error)throw this.logger().error(`Model returned an error:`,c),new Y(c.message||`Unknown inference error`,`inference_error`);if(t){Array.isArray(c)||(c=[c]);for(let t of c)(r=e.onData)==null||r.call(e,t),i=t}if(!o.has_more){a=!0;break}}}finally{a||(yield this.cancelRequest(n))}return i})}checkWasmVersion(e){return h(this,null,function*(){let t=e=>e?.split(`-`).pop();if(t(e)===t(F))return;let n=`wasm file version (${e??`unknown`}) does not match the expected version (${F})`;if(this.config.skipVersionCheck)this.logger().warn(n);else throw yield this.exit(),new Y(`${n}. Use the wasm file from the same release, or set skipVersionCheck to ignore this error`,`version_mismatch`)})}getWorkerResources(){let e={wasmPath:me(this.pathConfig.default),compat:!1};return(N()?!we():je())&&(this.compat?(this.compat.wasm===lt.wasm&&(this.logger().warn(`Compatibility mode is activated, using resources from CDN. To use local resources, please refer to @wllama/wllama-compat package.`),this.logger().warn(`IMPORTANT: Performance will be significantly degraded in compatibility mode.`)),e.wasmPath=me(this.compat.wasm),e.jsPath=this.compat.worker,e.compat=!0):this.logger().warn(`Not using compat mode, the browser does not support JSPI or wasm relaxed SIMD: WebGPU and models over 4GB are disabled`)),N()&&!M()&&this.logger().warn(`This version of Firefox does not support JSPI, WebGPU and models over 4GB are disabled. Consider updating it, or enabling "javascript.options.wasm_js_promise_integration" in "about:config".`),e}};m(Z,`RPC_NEEDS_ASYNC_READ`,`The model does not fit in one wasm instance (4GB): rpc workers need a browser with JSPI, or the compat build (see setCompat)`);var ht=Z,gt=`/minisearch/assets/wllama-DBdA1zH0.wasm`;async function Q(t){try{return new ht({default:gt},t)}catch(t){throw e(`Failed to create Wllama instance: ${t instanceof Error?t.message:`Unknown error`}`),t}}async function _t(t,n,r){e(`Initializing Wllama`);let i;try{i=await Q(r?.wllama),await i.loadModelFromUrl({url:yt(t,n)},r?.model);let a=Math.random().toString(36).charAt(2),o=(await i.createChatCompletion({messages:[{role:`user`,content:a}],max_tokens:1,...r?.chatTemplateKwargs?{chat_template_kwargs:r.chatTemplateKwargs}:{}})).choices[0]?.message,s=!!(o?.content||o?.reasoning_content);return e(`Wllama warmup ${s?`succeeded`:`failed`}.`),e(`Wllama initialized successfully`),i}catch(t){throw e(`Failed to initialize Wllama: ${t instanceof Error?t.message:`Unknown error`}`),await i?.exit().catch(t=>{e(`Failed to release Wllama after initialization failed: ${t instanceof Error?t.message:`Unknown error`}`)}),t}}async function vt(){e(`Clearing Wllama cache`);let t;try{t=await Q(),await t.cacheManager.clear(),e(`Wllama cache cleared successfully`)}catch(t){throw e(`Failed to clear Wllama cache: ${t instanceof Error?t.message:`Unknown error`}`),t}finally{await t?.exit().catch(t=>{e(`Failed to release Wllama after clearing cache: ${t instanceof Error?t.message:`Unknown error`}`)})}}function yt(e,t){return`https://huggingface.co/${e}/resolve/main/${t}`}async function bt(){try{let e=await new J().getModels({includeInvalid:!0}),t=new Set(e.filter(e=>e.validate()===ct.VALID).map(e=>e.url));return new Set(Object.entries(xt).filter(([,e])=>t.has(yt(e.hfRepoId,e.hfFilePath))).map(([e])=>e))}catch(t){return e(`Failed to read the Wllama model cache: ${t instanceof Error?t.message:`Unknown error`}`),new Set}}var $=()=>({cacheTypeK:`f16`,cacheTypeV:`f16`,flash_attn:!0,contextSize:t,shouldIncludeUrlsOnPrompt:!0,chatTemplateKwargs:{reasoning_effort:`low`},getSampling:()=>({})}),xt={"lfm2.5-230m":{...$(),label:`LFM2.5 230M`,hfRepoId:`Felladrin/gguf-sharded-UD-Q4_K_XL-LFM2.5-230M`,hfFilePath:`LFM2.5-230M-Q4_K_XL-00001-of-00003.gguf`,fileSizeInMegabytes:160},"littlelamb-290m":{...$(),label:`LittleLamb 290M`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-LittleLamb`,hfFilePath:`LittleLamb-i1-Q4_K_S-00001-of-00003.gguf`,fileSizeInMegabytes:231,reasoningBudgetTokens:1024},"gemma-3-270m":{...$(),label:`Gemma 3 270M`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-gemma-3-270m-it`,hfFilePath:`model.shard-00001-of-00002.gguf`,fileSizeInMegabytes:250},"smollm2-360m":{...$(),label:`SmolLM 2 360M`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-SmolLM2-360M-Instruct`,hfFilePath:`model.shard-00001-of-00005.gguf`,fileSizeInMegabytes:260},"minicpm4-0.5b":{...$(),label:`MiniCPM4 0.5B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-MiniCPM4-0.5B-QAT`,hfFilePath:`model.shard-00001-of-00005.gguf`,fileSizeInMegabytes:267},"qwen-3-0.6b":{...$(),label:`Qwen 3 0.6B`,hfRepoId:`Felladrin/gguf-sharded-UD-Q4_K_XL-Qwen3-0.6B`,hfFilePath:`model.shard-00001-of-00004.gguf`,fileSizeInMegabytes:406,reasoningBudgetTokens:1024},"qwen-3.5-0.8b":{...$(),label:`Qwen 3.5 0.8B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_M-Qwen3.5-0.8B`,hfFilePath:`Qwen3.5-0.8B-Q4_K_M-00001-of-00003.gguf`,fileSizeInMegabytes:533,reasoningBudgetTokens:1024},"lfm2.5-1.2b-instruct":{...$(),label:`LFM2.5 1.2B Instruct`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-LFM2.5-1.2B-Instruct`,hfFilePath:`LFM2.5-1.2B-Instruct-i1-Q4_K_S-00001-of-00007.gguf`,fileSizeInMegabytes:700},"granite-3.1-1b":{...$(),label:`Granite 3.1 1B [400M]`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-granite-3.1-1b-a400m-instruct`,hfFilePath:`model.shard-00001-of-00020.gguf`,fileSizeInMegabytes:775},"llama-3.2-1b":{...$(),label:`Llama 3.2 1B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-Llama-3.2-1B-Instruct`,hfFilePath:`model.shard-00001-of-00004.gguf`,fileSizeInMegabytes:776},"gemma-3-1b":{...$(),label:`Gemma 3 1B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-gemma-3-1b-it`,hfFilePath:`model.shard-00001-of-00003.gguf`,fileSizeInMegabytes:781},"olmo-2-0425-1b":{...$(),label:`OLMo 2 1B`,hfRepoId:`Felladrin/gguf-sharded-UD-Q4_K_XL-OLMo-2-0425-1B-Instruct`,hfFilePath:`model.shard-00001-of-00006.gguf`,fileSizeInMegabytes:967},"smollm2-1.7b":{...$(),label:`SmolLM 2 1.7B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-SmolLM2-1.7B-Instruct`,hfFilePath:`model.shard-00001-of-00012.gguf`,fileSizeInMegabytes:999},"falcon-3-1b":{...$(),label:`Falcon 3 1B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-Falcon3-1B-Instruct`,hfFilePath:`model.shard-00001-of-00005.gguf`,fileSizeInMegabytes:1020},"aceinstruct-1.5b":{...$(),label:`AceInstruct 1.5B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-AceInstruct-1.5B`,hfFilePath:`model.shard-00001-of-00006.gguf`,fileSizeInMegabytes:1070},"deepseek-r1-distill-qwen-1.5b":{...$(),label:`DeepSeek R1 Distill Qwen 1.5B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-DeepSeek-R1-Distill-Qwen-1.5B`,hfFilePath:`model.shard-00001-of-00006.gguf`,fileSizeInMegabytes:1070,reasoningBudgetTokens:1024},"internlm-2.5-1.8b":{...$(),label:`InternLM 2.5 1.8B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-internlm2_5-1_8b-chat`,hfFilePath:`model.shard-00001-of-00008.gguf`,fileSizeInMegabytes:1120},"qwen-3-1.7b":{...$(),label:`Qwen 3 1.7B`,hfRepoId:`Felladrin/gguf-sharded-UD-Q4_K_XL-Qwen3-1.7B`,hfFilePath:`model.shard-00001-of-00005.gguf`,fileSizeInMegabytes:1140,reasoningBudgetTokens:1024},"granite-3.3-2b":{...$(),label:`Granite 3.3 2B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-granite-3.3-2b-instruct`,hfFilePath:`model.shard-00001-of-00019.gguf`,fileSizeInMegabytes:1460},"exaone-3.5-2.4b":{...$(),label:`EXAONE 3.5 2.4B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-EXAONE-3.5-2.4B-Instruct`,hfFilePath:`model.shard-00001-of-00008.gguf`,fileSizeInMegabytes:1580},"gemma-2-2b":{...$(),label:`Gemma 2 2B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-gemma-2-2b-it`,hfFilePath:`model.shard-00001-of-00004.gguf`,fileSizeInMegabytes:1640},"megrez-3b":{...$(),label:`Megrez 3B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-Megrez-3B-Instruct`,hfFilePath:`model.shard-00001-of-00007.gguf`,fileSizeInMegabytes:1740},"spark-x2.6-1.7b":{...$(),label:`Spark X2.6 1.7B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_M-Spark-X2.6-1.7B`,hfFilePath:`Spark-X2.6-1.7B-Q4_K_M-00001-of-00004.gguf`,fileSizeInMegabytes:1769,reasoningBudgetTokens:1024},"smollm3-3b":{...$(),label:`SmolLM 3 3B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-SmolLM3-3B`,hfFilePath:`model.shard-00001-of-00009.gguf`,fileSizeInMegabytes:1820},"granite-3.1-3b":{...$(),label:`Granite 3.1 3B [800M]`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-granite-3.1-3b-a800m-instruct`,hfFilePath:`model.shard-00001-of-00033.gguf`,fileSizeInMegabytes:1900},"falcon-3-3b":{...$(),label:`Falcon 3 3B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-Falcon3-3B-Instruct`,hfFilePath:`model.shard-00001-of-00006.gguf`,fileSizeInMegabytes:1930},"llama-3.2-3b":{...$(),label:`Llama 3.2 3B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-Llama-3.2-3B-Instruct`,hfFilePath:`model.shard-00001-of-00007.gguf`,fileSizeInMegabytes:1930},"raon-1-nano-3b":{...$(),label:`Raon-1 nano 3B (wllama support pending)`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_M-raon-1-nano`,hfFilePath:`raon-1-nano-Q4_K_M-00001-of-00005.gguf`,fileSizeInMegabytes:2083,reasoningBudgetTokens:1024},"granite-4.2-3b":{...$(),label:`Granite 4.2 3B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-granite-4.2-3b`,hfFilePath:`granite-4.2-3b-Q4_K_S-00001-of-00005.gguf`,fileSizeInMegabytes:2143,reasoningBudgetTokens:1024},"phi-3.5-mini-3.8b":{...$(),label:`Phi 3.5 Mini 3.8B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-Phi-3.5-mini-instruct`,hfFilePath:`model.shard-00001-of-00034.gguf`,fileSizeInMegabytes:2190},"gemma-3-4b":{...$(),label:`Gemma 3 4B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-gemma-3-4b-it`,hfFilePath:`model.shard-00001-of-00005.gguf`,fileSizeInMegabytes:2380},"polaris-4b-preview":{...$(),label:`Polaris 4B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_S-Polaris-4B-Preview`,hfFilePath:`model.shard-00001-of-00008.gguf`,fileSizeInMegabytes:2380,reasoningBudgetTokens:1024},"qwen-3.5-4b":{...$(),label:`Qwen 3.5 4B`,hfRepoId:`Felladrin/gguf-sharded-UD-Q3_K_XL-Qwen3.5-4B`,hfFilePath:`Qwen3.5-4B-UD-Q3_K_XL-00001-of-00005.gguf`,fileSizeInMegabytes:2436,reasoningBudgetTokens:1024},"gemma-4-e2b":{...$(),label:`Gemma 4 E2B`,hfRepoId:`Felladrin/gguf-sharded-Q3_K_S-gemma-4-e2b-it`,hfFilePath:`gemma-4-e2b-it-Q3_K_S-00001-of-00005.gguf`,fileSizeInMegabytes:2446,reasoningBudgetTokens:1024},"phi-4-mini-reasoning":{...$(),label:`Phi 4 Mini Reasoning 3.8B`,hfRepoId:`Felladrin/gguf-sharded-UD-Q4_K_XL-Phi-4-mini-reasoning`,hfFilePath:`model.shard-00001-of-00005.gguf`,fileSizeInMegabytes:2460},"spark-x2.6-4b":{...$(),label:`Spark X2.6 4B`,hfRepoId:`Felladrin/gguf-sharded-Q4_K_M-Spark-X2.6-4B`,hfFilePath:`Spark-X2.6-4B-Q4_K_M-00001-of-00007.gguf`,fileSizeInMegabytes:3543,reasoningBudgetTokens:1024}};export{xt as a,_t as i,Q as n,bt as r,vt as t};